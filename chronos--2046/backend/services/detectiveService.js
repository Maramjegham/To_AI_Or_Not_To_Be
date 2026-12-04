
import db from '../config/db.js';

import {
    createInvestigation,
    getInvestigation,
    getMessages,
    addMessage,
    updateInvestigation,
    updateTuringInvestigation,
    closeExpiredInvestigation
} from '../models/investigationModel.js';

import {
    analyzeConversation,
    MAX_ANSWERS,
    FIRST_QUESTION
} from './aiService.js';

import {
    startTuring,
    sendTuringMessage,
    quitTuring
} from './turingAdapter.js';

import {
    generateToken,
    hashToken,
    verifyToken
} from '../utils/security.js';


const TURING_MAX_ANSWERS = 8;


// Gestion des erreurs

function createError(message, status) {

    const error = new Error(message);

    error.status = status;

    return error;

}


// Identification du moteur

function getProvider() {

    const provider =
        process.env.DETECTIVE_PROVIDER || 'legacy';

    if (
        !['legacy', 'turing_mock', 'turing']
            .includes(provider)
    ) {

        throw createError(
            'Moteur de conversation inconnu.',
            503
        );

    }

    return provider;

}


function isTuring(provider) {

    return (
        provider === 'turing' ||
        provider === 'turing_mock'
    );

}


function getMode(provider) {

    if (provider === 'turing_mock') {

        return 'simulation';

    }

    if (provider === 'turing') {

        return 'ai';

    }

    return process.env.AI_API_URL
        ? 'ai'
        : 'demo';

}


// Correspondance des GIF

function getReaction(gifState) {

    const reactions = {

        searching: 'start',

        thinking: 'doubt',

        have_idea: 'examining',

        laughing: 'laugh',

        verdict_ai: 'ai',

        verdict_human: 'human',

        uncertain: 'doubt',

        quit: 'start'

    };

    return reactions[gifState] || 'start';

}


// Conversion du rapport Turing

function formatVerdict(report, provider, gifState) {

    if (!report) return null;

    let conclusion = 'Origine indéterminée';

    if (gifState === 'verdict_human') {

        conclusion = 'Humain probable';

    }

    if (gifState === 'verdict_ai') {

        conclusion = 'IA probable';

    }

    return {

        ...report,

        title: 'Dossier confidentiel',

        conclusion,

        explanation:
            report.headline ||
            report.text ||
            'Consultez le rapport du détective.',

        indicators:
            Array.isArray(report.main_evidence)
                ? report.main_evidence
                : [],

        uncertainties:
            Array.isArray(report.limitations)
                ? report.limitations
                : [],

        simulated: provider === 'turing_mock'

    };

}


// Format compatible avec notre frontend

function formatTuringResponse(id, data, provider) {

    return {

        id,

        exchanges: data.turn,

        maxAnswers: TURING_MAX_ANSWERS,

        question: data.reply,

        reply: data.reply,

        gif_state: data.gif_state,

        reaction: getReaction(data.gif_state),

        phase: data.phase,

        finished: data.finished,

        suspicion: data.suspicion,

        notice: data.notice ?? null,

        report: data.report ?? null,

        verdict: formatVerdict(
            data.report,
            provider,
            data.gif_state
        ),

        mode: getMode(provider),

        provider

    };

}


// Demarrage d'une enquete

export async function startInvestigation() {

    const token = generateToken();

    const tokenHash = hashToken(token);

    const provider = getProvider();


    // Nouveau moteur Turing

    if (isTuring(provider)) {

        const data = await startTuring();

        if (data.finished || data.turn !== 0) {

            throw createError(
                'Session initiale Turing invalide.',
                502
            );

        }

        let id;

        try {

            id = await createInvestigation(

                data.reply,

                tokenHash,

                {

                    turingSessionId: data.session_id,

                    provider,

                    phase: data.phase,

                    gifState: data.gif_state,

                    notice: data.notice,

                    suspicion: data.suspicion

                }

            );

        } catch (error) {

            // Fermer la session distante si
            // la creation locale echoue.

            await quitTuring(
                data.session_id
            ).catch(() => {});

            throw error;

        }

        return {

            ...formatTuringResponse(
                id,
                data,
                provider
            ),

            token

        };

    }


    // Ancien moteur de demonstration

    const id = await createInvestigation(

        FIRST_QUESTION,

        tokenHash,

        { provider: 'legacy' }

    );

    return {

        id,

        token,

        exchanges: 0,

        maxAnswers: MAX_ANSWERS,

        question: FIRST_QUESTION,

        verdict: null,

        finished: false,

        reaction: 'start',

        phase: 'intro',

        mode: getMode('legacy'),

        provider: 'legacy'

    };

}


// Envoyer une reponse

export async function submitAnswer(

    id,

    answer,

    expectedExchanges,

    token,

    metrics = {}

) {

    const connection = await db.getConnection();

    let remoteRequestStarted = false;

    try {

        await connection.beginTransaction();

        const investigation =
            await getInvestigation(
                id,
                connection,
                true
            );


        // Verification de la securite

        if (

            !investigation ||

            !verifyToken(
                token,
                investigation.token_hash
            )

        ) {

            throw createError(
                'Enquête introuvable ou accès refusé.',
                404
            );

        }


        const provider =
            investigation.provider || 'legacy';

        const maxAnswers = isTuring(provider)
            ? TURING_MAX_ANSWERS
            : MAX_ANSWERS;


        // Verification de la progression

        if (

            investigation.status === 'finished' ||

            investigation.exchanges >= maxAnswers

        ) {

            throw createError(
                'Cette enquête est déjà terminée.',
                409
            );

        }

        if (

            investigation.exchanges !==
            expectedExchanges

        ) {

            throw createError(
                "Cette étape de l'enquête a déjà changé.",
                409
            );

        }


        // Nouveau moteur Turing

        if (isTuring(provider)) {

            if (provider !== getProvider()) {

                throw createError(
                    'Le moteur a changé. Commencez une nouvelle enquête.',
                    409
                );

            }

            if (!investigation.turing_session_id) {

                throw createError(
                    'Session Turing manquante.',
                    409
                );

            }

            remoteRequestStarted = true;

            const data = await sendTuringMessage(

                investigation.turing_session_id,

                answer,

                metrics

            );

            if (

                data.turn !==
                    investigation.exchanges + 1 ||

                data.turn > TURING_MAX_ANSWERS ||

                (
                    data.turn === TURING_MAX_ANSWERS &&
                    !data.finished
                )

            ) {

                throw createError(
                    'Progression Turing incohérente.',
                    502
                );

            }


            await addMessage(

                connection,

                id,

                'visitor',

                answer

            );

            await addMessage(

                connection,

                id,

                'detective',

                data.reply

            );

            await updateTuringInvestigation(

                connection,

                id,

                data

            );

            await connection.commit();

            remoteRequestStarted = false;

            return formatTuringResponse(

                id,

                {

                    ...data,

                    notice:
                        data.notice ??
                        investigation.notice

                },

                provider

            );

        }


        // Ancien moteur

        await addMessage(

            connection,

            id,

            'visitor',

            answer

        );

        const messages =
            await getMessages(id, connection);

        const exchanges =
            investigation.exchanges + 1;

        const result = await analyzeConversation(

            messages.map(({ role, content }) => ({

                role,

                content

            })),

            exchanges

        );

        if (result.question) {

            await addMessage(

                connection,

                id,

                'detective',

                result.question

            );

        }

        await updateInvestigation(

            connection,

            id,

            exchanges,

            result.verdict

        );

        await connection.commit();

        return {

            id,

            exchanges,

            maxAnswers: MAX_ANSWERS,

            question: result.question,

            verdict: result.verdict,

            finished: Boolean(result.verdict),

            reaction: result.reaction || 'start',

            phase: result.verdict
                ? 'verdict'
                : 'question',

            mode: getMode('legacy'),

            provider: 'legacy'

        };

    } catch (error) {

        await connection.rollback();

        // Une requete distante peut avoir ete traitee
        // meme si la reponse a ete perdue.
        // Ne pas renvoyer automatiquement le message.

        if (remoteRequestStarted) {

            await closeExpiredInvestigation(
                connection,
                id
            );

            if (error.status === 404) {

                throw createError(
                    'Session IA expirée. Commencez une nouvelle enquête.',
                    404
                );

            }

            throw createError(
                'Session IA interrompue. Commencez une nouvelle enquête.',
                409
            );

        }

        throw error;

    } finally {

        connection.release();

    }

}


// Abandonner une enquete

export async function quitInvestigation(id, token) {

    const connection = await db.getConnection();

    let remoteRequestStarted = false;

    try {

        await connection.beginTransaction();

        const investigation =
            await getInvestigation(
                id,
                connection,
                true
            );

        if (

            !investigation ||

            !verifyToken(
                token,
                investigation.token_hash
            )

        ) {

            throw createError(
                'Enquête introuvable ou accès refusé.',
                404
            );

        }

        if (investigation.status === 'finished') {

            throw createError(
                'Cette enquête est déjà terminée.',
                409
            );

        }

        const provider =
            investigation.provider || 'legacy';

        let data;

        if (isTuring(provider)) {

            if (provider !== getProvider()) {

                throw createError(
                    'Le moteur de conversation a changé.',
                    409
                );

            }

            remoteRequestStarted = true;

            data = await quitTuring(
                investigation.turing_session_id
            );

            if (
                !data.finished ||
                data.phase !== 'quit' ||
                data.turn !== investigation.exchanges
            ) {

                throw createError(
                    "Réponse d'abandon invalide.",
                    502
                );

            }

        } else {

            data = {

                reply:
                    'Merci pour votre visite. Notre enquête s’arrête ici.',

                turn: investigation.exchanges,

                phase: 'quit',

                gif_state: 'quit',

                finished: true,

                suspicion: null,

                report: null

            };

        }

        // Aucun verdict en cas d'abandon

        data.report = null;

        await addMessage(

            connection,

            id,

            'detective',

            data.reply

        );

        await updateTuringInvestigation(

            connection,

            id,

            data

        );

        await connection.commit();

        remoteRequestStarted = false;

        return formatTuringResponse(

            id,

            data,

            provider

        );

    } catch (error) {

        await connection.rollback();

        if (remoteRequestStarted) {

            await closeExpiredInvestigation(
                connection,
                id
            );

            throw createError(
                'Session interrompue et fermée sans verdict.',
                error.status === 404 ? 404 : 409
            );

        }

        throw error;

    } finally {

        connection.release();

    }

}


// Recuperer le rapport final

export async function getReport(id, token) {

    const investigation =
        await getInvestigation(id);

    if (

        !investigation ||

        !verifyToken(
            token,
            investigation.token_hash
        )

    ) {

        throw createError(
            'Enquête introuvable ou accès refusé.',
            404
        );

    }

    if (investigation.status !== 'finished') {

        throw createError(
            "L'enquête n'est pas encore terminée.",
            409
        );

    }

    const messages = await getMessages(id);

    const report =
        typeof investigation.verdict === 'string'

            ? JSON.parse(investigation.verdict)

            : investigation.verdict;

    const provider =
        investigation.provider || 'legacy';

    return {

        id,

        status: investigation.status,

        exchanges: investigation.exchanges,

        createdAt: investigation.created_at,

        phase: investigation.phase,

        gif_state: investigation.gif_state,

        provider,

        mode: getMode(provider),

        finished: true,

        messages,

        report: isTuring(provider)
            ? report
            : null,

        verdict: isTuring(provider)

            ? formatVerdict(
                report,
                provider,
                investigation.gif_state
            )

            : report

    };

}
