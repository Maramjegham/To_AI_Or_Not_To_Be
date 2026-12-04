
import db from '../config/db.js';

import { randomUUID } from 'node:crypto';


// Creation d'une nouvelle enquete

export async function createInvestigation(
    firstQuestion,
    tokenHash,
    options = {}
) {

    const id = randomUUID();

    const connection = await db.getConnection();

    try {

        await connection.beginTransaction();

        await connection.execute(`

            INSERT INTO investigations (

                id,
                status,
                exchanges,
                token_hash,
                turing_session_id,
                provider,
                phase,
                gif_state,
                notice,
                suspicion

            )

            VALUES (?, 'active', 0, ?, ?, ?, ?, ?, ?, ?)

        `, [

            id,

            tokenHash,

            options.turingSessionId ?? null,

            options.provider ?? 'legacy',

            options.phase ?? 'intro',

            options.gifState ?? 'searching',

            options.notice ?? null,

            options.suspicion ?? null

        ]);


        await connection.execute(`

            INSERT INTO messages (

                investigation_id,
                role,
                content

            )

            VALUES (?, 'detective', ?)

        `, [

            id,

            firstQuestion

        ]);

        await connection.commit();

        return id;

    } catch (error) {

        await connection.rollback();

        throw error;

    } finally {

        connection.release();

    }

}


// Recuperer une enquete

export async function getInvestigation(
    id,
    connection = db,
    lock = false
) {

    const [rows] = await connection.execute(`

        SELECT *

        FROM investigations

        WHERE id = ?

        ${lock ? 'FOR UPDATE' : ''}

    `, [id]);

    return rows[0] || null;

}


// Recuperer les messages

export async function getMessages(
    id,
    connection = db
) {

    const [rows] = await connection.execute(`

        SELECT

            id,
            role,
            content,
            created_at

        FROM messages

        WHERE investigation_id = ?

        ORDER BY id ASC

    `, [id]);

    return rows;

}


// Ajouter un message

export async function addMessage(
    connection,
    id,
    role,
    content
) {

    await connection.execute(`

        INSERT INTO messages (

            investigation_id,
            role,
            content

        )

        VALUES (?, ?, ?)

    `, [

        id,

        role,

        content

    ]);

}


// Mise a jour de l'ancien mode

export async function updateInvestigation(
    connection,
    id,
    exchanges,
    verdict
) {

    await connection.execute(`

        UPDATE investigations

        SET

            exchanges = ?,

            status = ?,

            verdict = ?,

            phase = ?

        WHERE id = ?

    `, [

        exchanges,

        verdict ? 'finished' : 'active',

        verdict ? JSON.stringify(verdict) : null,

        verdict ? 'verdict' : 'question',

        id

    ]);

}


// Mise a jour d'une enquete Turing

export async function updateTuringInvestigation(
    connection,
    id,
    data
) {

    const finished = data.finished === true;

    const report =
        data.phase === 'quit'
            ? null
            : data.report ?? null;

    await connection.execute(`

        UPDATE investigations

        SET

            exchanges = ?,

            status = ?,

            verdict = ?,

            phase = ?,

            gif_state = ?,

            suspicion = ?,

            notice = COALESCE(?, notice)

        WHERE id = ?

    `, [

        data.turn,

        finished ? 'finished' : 'active',

        report ? JSON.stringify(report) : null,

        data.phase,

        data.gif_state ?? 'searching',

        data.suspicion ?? null,

        data.notice ?? null,

        id

    ]);

}


// Terminer une session expiree sans verdict

export async function closeExpiredInvestigation(
    connection,
    id
) {

    await connection.execute(`

        UPDATE investigations

        SET

            status = 'finished',

            phase = 'closed',

            gif_state = 'uncertain',

            verdict = NULL

        WHERE id = ?

          AND status = 'active'

    `, [id]);

}
