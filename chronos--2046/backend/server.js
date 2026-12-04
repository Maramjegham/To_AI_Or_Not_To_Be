
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import 'dotenv/config';

import db from './config/db.js';
import detectiveRoutes from './routes/detectiveRoutes.js';

const app = express();

const PORT = Number(process.env.PORT || 5000);

const allowedOrigins = (
    process.env.FRONTEND_URL ||
    'http://localhost:5173'
).split(',').map(origin => origin.trim());

app.disable('x-powered-by');

app.use(helmet());

app.use(cors({

    origin(origin, callback) {

        if (!origin || allowedOrigins.includes(origin) || origin === 'http://localhost:5173' || origin === 'http://127.0.0.1:5173') {

            return callback(null, true);

        }

        const error = new Error('Origine non autorisee.');

        error.status = 403;

        callback(error);

    },

    methods: ['GET', 'POST', 'OPTIONS'],

    allowedHeaders: [
        'Content-Type',
        'Authorization'
    ]

}));

app.use(express.json({
    limit: '32kb'
}));

app.use('/api', rateLimit({

    windowMs: 60 * 1000,

    max: 100,

    standardHeaders: true,

    legacyHeaders: false,

    message: {

        success: false,

        message: 'Trop de requetes.'

    }

}));

// Informations du projet

app.get('/', (req, res) => {

    res.json({

        project: 'To IA or not to BE',

        application: 'Inspector Bean',

        edition: 2026,

        version: '1.0.0',

        server: 'online'

    });

});

// Verification de MySQL

app.get('/api/health', async (req, res) => {

    try {

        await db.query('SELECT 1');

        res.json({

            success: true,

            server: 'online',

            database: 'connected',

            timestamp: new Date().toISOString()

        });

    } catch (error) {

        console.error(error.message);

        res.status(503).json({

            success: false,

            database: 'disconnected'

        });

    }

});

// API du chatbot uniquement

app.use('/api/detective', detectiveRoutes);

// Route introuvable

app.use((req, res) => {

    res.status(404).json({

        success: false,

        message: 'Route introuvable.'

    });

});

// Gestion des erreurs

app.use((error, req, res, next) => {

    const status = error.status || 500;

    console.error(status, error.message);

    res.status(status).json({

        success: false,

        message: status >= 500

            ? 'Erreur interne du serveur.'

            : error.message

    });

});

// Demarrage du serveur

const server = app.listen(PORT, '0.0.0.0', () => {

    console.log('================================');

    console.log('     INSPECTOR BEAN - 2026');

    console.log('     TO IA OR NOT TO BE');

    console.log('================================');

    console.log(`Server: http://localhost:${PORT}`);

    console.log(`Health: http://localhost:${PORT}/api/health`);

    console.log('================================');

});

// Fermeture propre

function shutdown() {

    server.close(async () => {

        await db.end();

        process.exit(0);

    });

}

process.on('SIGINT', shutdown);

process.on('SIGTERM', shutdown);

