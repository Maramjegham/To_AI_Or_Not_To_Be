
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    generateToken,
    hashToken,
    verifyToken
} from '../utils/security.js';

test('Un token est genere correctement', () => {
    const token = generateToken();

    assert.equal(typeof token, 'string');
    assert.ok(token.length > 0);
});

test('Le token contient 64 caracteres hexadecimaux', () => {
    const token = generateToken();

    assert.match(token, /^[a-f0-9]{64}$/i);
});

test('Deux tokens sont differents', () => {
    assert.notEqual(
        generateToken(),
        generateToken()
    );
});

test('Cent tokens generes sont uniques', () => {
    const tokens = new Set();

    for (let i = 0; i < 100; i++) {
        tokens.add(generateToken());
    }

    assert.equal(tokens.size, 100);
});

test('Le hash contient 64 caracteres', () => {
    const hash = hashToken(generateToken());

    assert.equal(hash.length, 64);
});

test('Le hash ne contient pas le token original', () => {
    const token = generateToken();

    assert.notEqual(
        token,
        hashToken(token)
    );
});

test('Le hash est deterministe', () => {
    const token = generateToken();

    assert.equal(
        hashToken(token),
        hashToken(token)
    );
});

test('Deux tokens produisent des hash differents', () => {
    assert.notEqual(
        hashToken(generateToken()),
        hashToken(generateToken())
    );
});

test('Un token valide est accepte', () => {
    const token = generateToken();

    assert.equal(
        verifyToken(token, hashToken(token)),
        true
    );
});

test('Un faux token est refuse', () => {
    const token = generateToken();

    assert.equal(
        verifyToken(
            generateToken(),
            hashToken(token)
        ),
        false
    );
});

test('Un token modifie est refuse', () => {
    const token = generateToken();

    const modified =
        (token[0] === 'a' ? 'b' : 'a') +
        token.slice(1);

    assert.equal(
        verifyToken(
            modified,
            hashToken(token)
        ),
        false
    );
});

test('Un token vide est refuse', () => {
    assert.equal(
        verifyToken(
            '',
            hashToken(generateToken())
        ),
        false
    );
});
