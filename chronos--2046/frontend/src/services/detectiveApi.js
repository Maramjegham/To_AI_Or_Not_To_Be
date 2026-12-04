import { apiRequest } from './api';

const ALLOWED_METRICS = [
    'response_time_ms',
    'typed_chars',
    'pasted_chars'
];

export async function startInvestigation() {
    const data = await apiRequest('/detective/start', {
        method: 'POST',
        body: JSON.stringify({})
    });

    return {
        ...data,
        finished: Boolean(data.finished),
        answers: []
    };
}

export async function interrogate(session, answer, metrics = {}) {
    const text = answer.trim();

    if (!text) {
        throw new Error('Veuillez écrire une réponse.');
    }

    if (session.finished) {
        throw new Error('Cette enquête est terminée.');
    }

    const body = {
        id: session.id,
        answer: text,
        expectedExchanges: session.exchanges
    };

    for (const key of ALLOWED_METRICS) {
        const value = metrics[key];

        if (Number.isInteger(value) && value >= 0) {
            body[key] = value;
        }
    }

    const data = await apiRequest('/detective/answer', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session.token}`
        },
        body: JSON.stringify(body)
    });

    return {
        ...session,
        ...data,
        token: session.token,
        notice: data.notice ?? session.notice,
        finished: data.finished ?? Boolean(data.verdict),
        answers: [...(session.answers || []), text]
    };
}

export async function quitInvestigation(session) {
    const data = await apiRequest('/detective/quit', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${session.token}`
        },
        body: JSON.stringify({
            id: session.id
        })
    });

    return {
        ...session,
        ...data,
        token: session.token,
        notice: data.notice ?? session.notice,
        finished: true,
        verdict: null,
        report: null
    };
}

export async function getInvestigationReport(session) {
    return apiRequest(`/detective/${session.id}/report`, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${session.token}`
        }
    });
}
