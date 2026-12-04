
const VALID_GIF_STATES = new Set([
    'searching',
    'thinking',
    'have_idea',
    'laughing',
    'verdict_ai',
    'verdict_human',
    'uncertain',
    'quit'
]);

const VALID_PHASES = new Set([
    'intro',
    'question',
    'verdict',
    'quit',
    'closed'
]);


// Gestion des erreurs de l'API

export class TuringApiError extends Error {

    constructor(message, status = 502) {

        super(message);

        this.name = 'TuringApiError';

        this.status = status;
        this.statusCode = status;

    }

}


// Adresse du serveur IA

function getBaseUrl() {

    const url = process.env.TURING_API_URL?.trim();

    if (!url) {

        throw new TuringApiError(
            "L'adresse de l'API Turing n'est pas configuree.",
            503
        );

    }

    return url.replace(/\/+$/, '');

}


// Communication avec le serveur IA

async function request(endpoint, body) {

    const url = `${getBaseUrl()}${endpoint}`;

    let response;

    try {

        response = await fetch(url, {

            method: 'POST',

            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json'
            },

            body: JSON.stringify(body),

            signal: AbortSignal.timeout(30000)

        });

    } catch (error) {

        if (
            error.name === 'TimeoutError' ||
            error.name === 'AbortError'
        ) {

            throw new TuringApiError(
                "Le serveur IA met trop de temps a repondre.",
                504
            );

        }

        throw new TuringApiError(
            "Impossible de contacter le serveur IA.",
            503
        );

    }


    // Session expiree

    if (response.status === 404) {

        throw new TuringApiError(
            "Session ou route IA introuvable.",
            404
        );

    }


    // Autres erreurs HTTP

    if (!response.ok) {

        throw new TuringApiError(
            `Erreur du serveur IA : HTTP ${response.status}`,
            502
        );

    }


    // Lecture du JSON

    let data;

    try {

        data = await response.json();

    } catch {

        throw new TuringApiError(
            "Le serveur IA a retourne un JSON invalide.",
            502
        );

    }

    return normalizeResponse(data);

}


// Validation des reponses

function normalizeResponse(data) {

    if (
        !data ||
        typeof data !== 'object' ||
        typeof data.reply !== 'string' ||
        typeof data.finished !== 'boolean' ||
        !Number.isInteger(data.turn) ||
        data.turn < 0
    ) {

        throw new TuringApiError(
            "Reponse du serveur IA invalide.",
            502
        );

    }

    if (!VALID_PHASES.has(data.phase)) {

        throw new TuringApiError(
            "Phase de conversation inconnue.",
            502
        );

    }

    const gifState = VALID_GIF_STATES.has(
        data.gif_state
    )
        ? data.gif_state
        : 'searching';

    const suspicion =
        typeof data.suspicion === 'number' &&
        Number.isFinite(data.suspicion)
            ? Math.min(1, Math.max(0, data.suspicion))
            : null;

    if (
        data.phase === 'verdict' &&
        (!data.report ||
            typeof data.report !== 'object')
    ) {

        throw new TuringApiError(
            "Rapport final manquant.",
            502
        );

    }

    return {

        ...data,

        gif_state: gifState,

        suspicion,

        notice: data.notice ?? null,

        report: data.phase === 'quit'
            ? null
            : data.report ?? null

    };

}


// Demarrer une enquete

export async function startTuring() {

    const data = await request('/start', {});

    if (
        typeof data.session_id !== 'string' ||
        !data.session_id.trim()
    ) {

        throw new TuringApiError(
            "Identifiant de session IA manquant.",
            502
        );

    }

    return data;

}


// Envoyer un message

export async function sendTuringMessage(
    sessionId,
    text,
    metrics = {}
) {

    if (
        typeof sessionId !== 'string' ||
        !sessionId.trim()
    ) {

        throw new TuringApiError(
            "Session invalide.",
            400
        );

    }

    if (
        typeof text !== 'string' ||
        !text.trim()
    ) {

        throw new TuringApiError(
            "Le message est obligatoire.",
            400
        );

    }

    const body = {

        session_id: sessionId,

        text: text.trim()

    };


    // Donnees facultatives autorisees

    const allowedMetrics = [

        'response_time_ms',

        'typed_chars',

        'pasted_chars'

    ];

    for (const key of allowedMetrics) {

        const value = metrics?.[key];

        if (
            Number.isInteger(value) &&
            value >= 0
        ) {

            body[key] = value;

        }

    }

    return request('/message', body);

}


// Quitter sans verdict

export async function quitTuring(sessionId) {

    if (
        typeof sessionId !== 'string' ||
        !sessionId.trim()
    ) {

        throw new TuringApiError(
            "Session invalide.",
            400
        );

    }

    return request('/quit', {

        session_id: sessionId

    });

}
