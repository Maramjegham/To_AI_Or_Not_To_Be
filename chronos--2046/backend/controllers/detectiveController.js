
import {
    startInvestigation,
    submitAnswer,
    getReport,
    quitInvestigation
} from '../services/detectiveService.js';


const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;


// Recuperation du token

function getToken(req) {

    const authorization =
        req.headers.authorization || '';

    const match =
        authorization.match(/^Bearer ([a-f0-9]{64})$/i);

    return match ? match[1] : null;

}


// Gestion des erreurs

function handleError(error, res, next) {

    const status = error.status;

    if ([400, 401, 404, 409, 422, 502, 503, 504].includes(status)) {

        return res.status(status).json({

            success: false,

            message: error.message

        });

    }

    next(error);

}


// Demarrer une enquete

export async function start(req, res, next) {

    try {

        const data = await startInvestigation();

        res.status(201).json({

            success: true,

            data

        });

    } catch (error) {

        handleError(error, res, next);

    }

}


// Envoyer une reponse

export async function answer(req, res, next) {

    try {

        const token = getToken(req);

        if (!token) {

            return res.status(401).json({

                success: false,

                message: 'Authentification requise.'

            });

        }


        const {

            id,

            answer,

            expectedExchanges,

            response_time_ms,

            typed_chars,

            pasted_chars

        } = req.body || {};


        // Validation du message

        if (

            typeof id !== 'string' ||

            !uuidPattern.test(id) ||

            typeof answer !== 'string' ||

            !answer.trim() ||

            answer.trim().length > 1500 ||

            !Number.isInteger(expectedExchanges) ||

            expectedExchanges < 0 ||

            expectedExchanges >= 8

        ) {

            return res.status(400).json({

                success: false,

                message: 'Données invalides.'

            });

        }


        // Seules les mesures autorisees sont acceptees

        const metrics = {};

        const allowedMetrics = {

            response_time_ms,

            typed_chars,

            pasted_chars

        };

        for (const [key, value] of Object.entries(allowedMetrics)) {

            if (value === undefined) continue;

            if (

                !Number.isInteger(value) ||

                value < 0

            ) {

                return res.status(400).json({

                    success: false,

                    message: `Mesure invalide : ${key}`

                });

            }

            metrics[key] = value;

        }


        const data = await submitAnswer(

            id,

            answer.trim(),

            expectedExchanges,

            token,

            metrics

        );

        res.json({

            success: true,

            data

        });

    } catch (error) {

        handleError(error, res, next);

    }

}


// Quitter sans verdict

export async function quit(req, res, next) {

    try {

        const token = getToken(req);

        if (!token) {

            return res.status(401).json({

                success: false,

                message: 'Authentification requise.'

            });

        }

        const { id } = req.body || {};

        if (

            typeof id !== 'string' ||

            !uuidPattern.test(id)

        ) {

            return res.status(400).json({

                success: false,

                message: 'Identifiant invalide.'

            });

        }

        const data = await quitInvestigation(

            id,

            token

        );

        res.json({

            success: true,

            data

        });

    } catch (error) {

        handleError(error, res, next);

    }

}


// Recuperer le rapport final

export async function report(req, res, next) {

    try {

        const token = getToken(req);

        if (!token) {

            return res.status(401).json({

                success: false,

                message: 'Authentification requise.'

            });

        }

        if (!uuidPattern.test(req.params.id)) {

            return res.status(400).json({

                success: false,

                message: 'Identifiant invalide.'

            });

        }

        const data = await getReport(

            req.params.id,

            token

        );

        res.set('Cache-Control', 'no-store');

        res.json({

            success: true,

            data

        });

    } catch (error) {

        handleError(error, res, next);

    }

}
