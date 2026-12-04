
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    analyzeConversation,
    MAX_ANSWERS,
    FIRST_QUESTION
} from '../services/aiService.js';

// Tests du mode demonstration
delete process.env.AI_API_URL;
delete process.env.AI_API_KEY;

function createMessages(answer) {

    return [
        {
            role: 'detective',
            content: FIRST_QUESTION
        },
        {
            role: 'visitor',
            content: answer
        }
    ];

}

test('Le nombre maximum de reponses est six', () => {

    assert.equal(MAX_ANSWERS, 6);

});

test('La premiere question mentionne 2046', () => {

    assert.match(FIRST_QUESTION, /2046/);

});

test('La premiere question existe', () => {

    assert.ok(FIRST_QUESTION.length > 0);

});

test('La deuxieme question concerne les inventions', async () => {

    const result = await analyzeConversation(
        createMessages('Une machine temporelle.'),
        1
    );

    assert.match(result.question, /invention|découverte/i);

});

test('La troisieme question concerne la vie humaine', async () => {

    const result = await analyzeConversation(
        createMessages('Une nouvelle technologie médicale.'),
        2
    );

    assert.match(result.question, /vie des gens/i);

});

test('La quatrieme question compare 2026 et 2046', async () => {

    const result = await analyzeConversation(
        createMessages('La médecine a beaucoup progressé.'),
        3
    );

    assert.match(result.question, /2026/);
    assert.match(result.question, /2046/);

});

test('La cinquieme question concerne les souvenirs', async () => {

    const result = await analyzeConversation(
        createMessages('Les villes étaient plus agréables.'),
        4
    );

    assert.match(result.question, /mémoire|sensation/i);

});

test('La derniere question concerne la transmission', async () => {

    const result = await analyzeConversation(
        createMessages('Je me souviens de Teddy.'),
        5
    );

    assert.match(result.question, /générations futures/i);

});

test('Bean reagit aux reponses courtes', async () => {

    const result = await analyzeConversation(
        createMessages('Oui'),
        1
    );

    assert.match(result.question, /voyagez léger/i);

});

test('Bean reagit aux reponses longues', async () => {

    const result = await analyzeConversation(
        createMessages('Souvenir du futur. '.repeat(30)),
        2
    );

    assert.match(result.question, /pages infinies/i);

});

test('Bean reagit lorsque le visiteur pose une question', async () => {

    const result = await analyzeConversation(
        createMessages(
            'Pourquoi souhaitez-vous connaître mon identité ?'
        ),
        2
    );

    assert.match(result.question, /détective/i);

});

test('Aucun verdict avant la sixieme reponse', async () => {

    for (let step = 1; step < 6; step++) {

        const result = await analyzeConversation(
            createMessages('Un souvenir de mon voyage.'),
            step
        );

        assert.equal(result.verdict, null);

        assert.equal(typeof result.question, 'string');

    }

});

test('Un verdict apparait apres six reponses', async () => {

    const result = await analyzeConversation(
        createMessages('Préserver les réussites humaines.'),
        6
    );

    assert.ok(result.verdict);

});

test('Aucune nouvelle question apres le verdict', async () => {

    const result = await analyzeConversation(
        createMessages('Mon dernier souvenir.'),
        6
    );

    assert.equal(result.question, null);

});

test('Le verdict de demonstration est indetermine', async () => {

    const result = await analyzeConversation(
        createMessages('Je suis humain.'),
        6
    );

    assert.equal(
        result.verdict.conclusion,
        'Origine indéterminée'
    );

});

test('Le mode demonstration est clairement indique', async () => {

    const result = await analyzeConversation(
        createMessages('Mon témoignage.'),
        6
    );

    assert.equal(result.verdict.simulated, true);

});

test('Le verdict contient une explication', async () => {

    const result = await analyzeConversation(
        createMessages('Mon témoignage.'),
        6
    );

    assert.ok(result.verdict.explanation.length > 0);

});

test('Le verdict contient des incertitudes', async () => {

    const result = await analyzeConversation(
        createMessages('Mon témoignage.'),
        6
    );

    assert.ok(
        result.verdict.uncertainties.length > 0
    );

});

test('Le verdict ne fabrique pas de preuves', async () => {

    const result = await analyzeConversation(
        createMessages('Je suis une intelligence artificielle.'),
        6
    );

    assert.deepEqual(
        result.verdict.indicators,
        []
    );

});

test('Une conversation ne constitue pas une preuve identitaire', async () => {

    const result = await analyzeConversation(
        createMessages('Je suis humain.'),
        6
    );

    assert.ok(
        result.verdict.uncertainties.some(
            text => /preuve d'identité/i.test(text)
        )
    );

});
