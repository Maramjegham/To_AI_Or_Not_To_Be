
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    analyzeConversation
} from '../services/aiService.js';

const messages = [
    {
        role: 'detective',
        content: 'Que retenez-vous de 2046 ?'
    },
    {
        role: 'visitor',
        content: 'Les progres de la medecine.'
    }
];

async function withMock(mockFetch, action) {

    const oldFetch = globalThis.fetch;
    const oldUrl = process.env.AI_API_URL;
    const oldKey = process.env.AI_API_KEY;

    process.env.AI_API_URL =
        'https://example.test/analyze';

    process.env.AI_API_KEY = 'test-key';

    globalThis.fetch = mockFetch;

    try {

        await action();

    } finally {

        globalThis.fetch = oldFetch;

        if (oldUrl === undefined) {
            delete process.env.AI_API_URL;
        } else {
            process.env.AI_API_URL = oldUrl;
        }

        if (oldKey === undefined) {
            delete process.env.AI_API_KEY;
        } else {
            process.env.AI_API_KEY = oldKey;
        }
    }
}

function mockResponse(data) {
    return async () => ({
        ok: true,
        json: async () => data
    });
}

test('Le moteur IA peut retourner une question', async () => {

    await withMock(
        mockResponse({
            question: 'Quelle invention vous a marque ?'
        }),

        async () => {

            const result =
                await analyzeConversation(messages, 1);

            assert.equal(
                result.question,
                'Quelle invention vous a marque ?'
            );

            assert.equal(result.verdict, null);
        }
    );
});

test('Le backend transmet les messages au moteur IA', async () => {

    await withMock(

        async (url, options) => {

            assert.equal(
                url,
                'https://example.test/analyze'
            );

            assert.equal(options.method, 'POST');

            const body = JSON.parse(options.body);

            assert.deepEqual(body.messages, messages);
            assert.equal(body.exchanges, 1);
            assert.equal(body.maxAnswers, 6);
            assert.equal(body.final, false);

            return {
                ok: true,
                json: async () => ({
                    question: 'Continuez votre recit.'
                })
            };
        },

        async () => {
            await analyzeConversation(messages, 1);
        }
    );
});

test('La cle API est transmise correctement', async () => {

    await withMock(

        async (url, options) => {

            assert.equal(
                options.headers.Authorization,
                'Bearer test-key'
            );

            return {
                ok: true,
                json: async () => ({
                    question: 'Continuez.'
                })
            };
        },

        async () => {
            await analyzeConversation(messages, 1);
        }
    );
});

test('Une question vide est refusee', async () => {

    await withMock(

        mockResponse({ question: ' ' }),

        async () => {

            await assert.rejects(
                () => analyzeConversation(messages, 1)
            );
        }
    );
});

test('Une erreur du moteur IA est geree', async () => {

    await withMock(

        async () => ({
            ok: false,
            status: 503
        }),

        async () => {

            await assert.rejects(
                () => analyzeConversation(messages, 1)
            );
        }
    );
});

test('Un verdict valide est accepte', async () => {

    await withMock(

        mockResponse({
            verdict: {
                conclusion: 'Origine indeterminee',
                explanation: 'Analyse insuffisante.',
                indicators: ['Reponse detaillee'],
                uncertainties: ['Identite non verifiable']
            }
        }),

        async () => {

            const result =
                await analyzeConversation(messages, 6);

            assert.ok(result.verdict);
            assert.equal(result.verdict.simulated, false);
            assert.equal(result.question, null);
        }
    );
});

test('Un verdict sans explication est refuse', async () => {

    await withMock(

        mockResponse({
            verdict: {
                conclusion: 'Humain'
            }
        }),

        async () => {

            await assert.rejects(
                () => analyzeConversation(messages, 6)
            );
        }
    );
});

test('Un verdict sans incertitudes est refuse', async () => {

    await withMock(

        mockResponse({
            verdict: {
                conclusion: 'Humain',
                explanation: 'Analyse du texte.',
                indicators: [],
                uncertainties: []
            }
        }),

        async () => {

            await assert.rejects(
                () => analyzeConversation(messages, 6)
            );
        }
    );
});

test('Le moteur IA est informe de la fin de session', async () => {

    await withMock(

        async (url, options) => {

            const body = JSON.parse(options.body);

            assert.equal(body.final, true);
            assert.equal(body.exchanges, 6);

            return {
                ok: true,
                json: async () => ({
                    verdict: {
                        conclusion: 'Indetermine',
                        explanation: 'Analyse terminee.',
                        indicators: [],
                        uncertainties: ['Doute persistant']
                    }
                })
            };
        },

        async () => {
            await analyzeConversation(messages, 6);
        }
    );
});
