import { useState, useRef } from 'react';

import {
    startInvestigation,
    interrogate,
    quitInvestigation
} from '../services/detectiveApi';


const GIF_REACTIONS = {
    searching: 'start',
    thinking: 'doubt',
    have_idea: 'examining',
    laughing: 'laugh',
    verdict_ai: 'ai',
    verdict_human: 'human',
    uncertain: 'doubt',
    quit: 'start'
};


function resolveReaction(data) {

    // Le GIF est choisi par Turing.

    if (data.gif_state) {
        return GIF_REACTIONS[data.gif_state] || 'start';
    }

    // Compatibilite avec notre ancien moteur.

    if (data.verdict) {

        if (
            data.mode === 'demo' ||
            data.verdict.simulated
        ) {
            return 'doubt';
        }

        const conclusion = String(
            data.verdict.conclusion || ''
        )
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();

        if (
            [
                'humain',
                'humain probable',
                'probablement humain',
                'origine humaine probable'
            ].includes(conclusion)
        ) {
            return 'human';
        }

        if (
            [
                'ia',
                'ia probable',
                'probablement ia',
                'intelligence artificielle',
                'origine artificielle probable'
            ].includes(conclusion)
        ) {
            return 'ai';
        }

        return 'doubt';
    }

    return [
        'start',
        'examining',
        'laugh',
        'doubt'
    ].includes(data.reaction)
        ? data.reaction
        : 'start';
}


function createMessage(role, content) {

    return {
        id: crypto.randomUUID(),
        role,
        content
    };

}


export default function useDetective() {

    const [session, setSession] = useState(null);

    const [messages, setMessages] = useState([]);

    const [reaction, setReaction] = useState('start');

    const [loading, setLoading] = useState(false);

    const [error, setError] = useState('');

    const busy = useRef(false);


    // Installer une nouvelle session

    function installSession(data) {

        setSession(data);

        setMessages([
            createMessage(
                'detective',
                data.reply || data.question
            )
        ]);

        setReaction(resolveReaction(data));

    }


    // Demarrer une enquete

    async function start() {

        if (busy.current) return false;

        busy.current = true;

        setLoading(true);
        setError('');
        setReaction('examining');

        try {

            const data = await startInvestigation();

            installSession(data);

            return true;

        } catch (err) {

            setError(err.message);

            setReaction('start');

            return false;

        } finally {

            busy.current = false;

            setLoading(false);

        }

    }


    // Envoyer une reponse

    async function send(answer, metrics = {}) {

        const text = answer.trim();

        if (
            busy.current ||
            !session ||
            session.finished ||
            !text
        ) {
            return false;
        }

        busy.current = true;

        setLoading(true);

        setError('');

        setReaction('examining');

        try {

            const data = await interrogate(
                session,
                text,
                metrics
            );

            setSession(data);

            setMessages(previous => {

                const next = [
                    ...previous,
                    createMessage('visitor', text)
                ];

                const reply =
                    data.reply || data.question;

                if (reply) {

                    next.push(
                        createMessage(
                            'detective',
                            reply
                        )
                    );

                }

                return next;

            });

            setReaction(resolveReaction(data));

            return true;

        } catch (err) {

            // Une session distante a expire.

            if (err.status === 404) {

                try {

                    const newSession =
                        await startInvestigation();

                    installSession(newSession);

                    setError(
                        'La session précédente a expiré. ' +
                        'Une nouvelle enquête a été ouverte.'
                    );

                    // Ne jamais renvoyer automatiquement
                    // la reponse dans la nouvelle session.

                    return false;

                } catch (restartError) {

                    setError(restartError.message);

                    setSession(previous => ({
                        ...previous,
                        finished: true,
                        phase: 'closed'
                    }));

                    setReaction('doubt');

                    return false;

                }

            }


            // Etat distant potentiellement desynchronise.

            if (
                [409, 503, 504].includes(err.status)
            ) {

                setSession(previous => ({
                    ...previous,
                    finished: true,
                    phase: 'closed'
                }));

                setReaction('doubt');

                setError(
                    err.message +
                    ' Commencez une nouvelle enquête.'
                );

                return false;

            }

            setError(err.message);

            setReaction(
                resolveReaction(session)
            );

            return false;

        } finally {

            busy.current = false;

            setLoading(false);

        }

    }


    // Quitter sans verdict

    async function quit() {

        if (
            busy.current ||
            !session ||
            session.finished
        ) {
            return false;
        }

        busy.current = true;

        setLoading(true);
        setError('');

        try {

            const data =
                await quitInvestigation(session);

            setSession(data);

            const reply =
                data.reply || data.question;

            if (reply) {

                setMessages(previous => [
                    ...previous,
                    createMessage(
                        'detective',
                        reply
                    )
                ]);

            }

            setReaction(
                resolveReaction(data)
            );

            return true;

        } catch (err) {

            setError(err.message);

            if (
                [404, 409, 503, 504].includes(
                    err.status
                )
            ) {

                setSession(previous => ({
                    ...previous,
                    finished: true,
                    phase: 'closed',
                    verdict: null,
                    report: null
                }));

                setReaction('doubt');

            }

            return false;

        } finally {

            busy.current = false;

            setLoading(false);

        }

    }


    // Reinitialisation locale

    function reset() {

        if (busy.current) return;

        setSession(null);

        setMessages([]);

        setReaction('start');

        setLoading(false);

        setError('');

    }


    return {

        session,

        messages,

        reaction,

        loading,

        error,

        start,

        send,

        quit,

        reset,

        finished:
            session?.finished ??
            Boolean(session?.verdict)

    };

}
