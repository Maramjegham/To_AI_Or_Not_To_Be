import {
    randomBytes,
    createHash,
    timingSafeEqual
} from 'node:crypto';

export function generateToken() {

    return randomBytes(32).toString('hex');

}

export function hashToken(token) {

    return createHash('sha256')
        .update(token)
        .digest('hex');

}

export function verifyToken(token, storedHash) {

    if (
        typeof token !== 'string' ||
        !/^[a-f0-9]{64}$/.test(token) ||
        typeof storedHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(storedHash)
    ) {
        return false;
    }

    const received = Buffer.from(
        hashToken(token),
        'hex'
    );

    const expected = Buffer.from(
        storedHash,
        'hex'
    );

    return timingSafeEqual(received, expected);

}