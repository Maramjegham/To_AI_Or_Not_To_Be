
import express from 'express';
import cors from 'cors';
import { randomUUID } from 'node:crypto';

const app = express();
const PORT = 8000;

app.use(cors());
app.use(express.json({ limit: '20kb' }));

const sessions = new Map();

const questions = [
    "Bonjour ! Je suis l'inspecteur Turing. Racontez-moi votre voyage en 2046.",

    "Quelle découverte scientifique vous a le plus marqué ?",

    "Intéressant... Pouvez-vous me donner un exemple précis ?",

    "Et comment cette invention a-t-elle changé votre quotidien ?",

    "Hmm... Quel détail de ce voyage vous revient spontanément ?",

    "Que diriez-vous aux générations futures à propos de cette découverte ?",

    "Pouvez-vous développer cette idée avec vos propres mots ?",

    "Une dernière question : quel souvenir souhaitez-vous préserver ?"
];

const gifStates = [
    'searching',
    'thinking',
    'have_idea',
    'laughing'
];

const notice =
    "Simulation locale : les réponses sont utilisées pour tester " +
    "le dialogue. Les données facultatives concernent uniquement " +
    "le temps de réponse et les caractères saisis ou collés.";


function createReport(session) {

    const verdicts = {
        human: {
            label: 'Humain probable',
            gif: 'verdict_human'
        },

        ai: {
            label: 'IA probable',
            gif: 'verdict_ai'
        },

        uncertain: {
            label: 'Indéterminé',
            gif: 'uncertain'
        }
    };

    const selected =
        verdicts[session.testVerdict] ||
        verdicts.uncertain;

    const report = {
        verdict_label: selected.label,

        confidence_text: 'Simulation uniquement',

        headline: 'Dossier confidentiel de simulation',

        main_evidence: session.answers.map((answer, index) =>
            `Réponse ${index + 1} : indice fictif de test.`
        ),

        contradictory_evidence: [
            "Aucune analyse réelle n'a été effectuée."
        ],

        limitations: [
            "Ce rapport est généré par un simulateur.",
            "Aucun modèle IA réel n'est utilisé.",
            "Le résultat ne prouve pas l'identité du visiteur."
        ],

        punchline:
            "Même un détective doit parfois accepter le doute."
    };

    report.text = [
        'DOSSIER CONFIDENTIEL',
        '',
        `Verdict : ${report.verdict_label}`,
        `Confiance : ${report.confidence_text}`,
        '',
        report.headline,
        '',
        'Indices principaux :',
        ...report.main_evidence,
        '',
        'Indices contradictoires :',
        ...report.contradictory_evidence,
        '',
        'Limites :',
        ...report.limitations,
        '',
        report.punchline
    ].join('\n');

    return {
        report,
        gif: selected.gif
    };
}


// Verification du serveur

app.get('/', (req, res) => {

    res.json({
        success: true,
        server: 'Inspecteur Turing Mock',
        mode: 'simulation',
        status: 'online'
    });

});


// Demarrer une nouvelle enquete

app.post('/start', (req, res) => {

    const sessionId = randomUUID();

    const requestedTurns = Number(
        process.env.MOCK_TURNS || 6
    );

    const maxTurns =
        Number.isInteger(requestedTurns) &&
        requestedTurns >= 5 &&
        requestedTurns <= 8
            ? requestedTurns
            : 6;

    const session = {
        id: sessionId,
        turn: 0,
        maxTurns,
        finished: false,
        phase: 'intro',
        suspicion: 0.5,
        answers: [],
        testVerdict:
            process.env.MOCK_VERDICT || 'uncertain'
    };

    sessions.set(sessionId, session);

    console.log(
        '[START]',
        sessionId,
        `Maximum : ${maxTurns}`
    );

    res.json({
        session_id: sessionId,
        reply: questions[0],
        notice,
        gif_state: 'searching',
        phase: 'intro',
        turn: 0,
        finished: false,
        suspicion: 0.5
    });

});


// Recevoir une reponse du visiteur

app.post('/message', async (req, res) => {

    const {
        session_id,
        text,
        response_time_ms,
        typed_chars,
        pasted_chars
    } = req.body || {};

    const session = sessions.get(session_id);

    if (!session) {

        return res.status(404).json({
            detail: 'Session expirée ou introuvable.'
        });

    }

    if (session.finished) {

        return res.json({
            session_id,
            reply: "Cette enquête est déjà terminée.",
            gif_state: session.finalGif || 'searching',
            phase: 'closed',
            turn: session.turn,
            finished: true,
            suspicion: session.suspicion,
            report: session.report || null
        });

    }

    if (
        typeof text !== 'string' ||
        !text.trim()
    ) {

        return res.status(422).json({
            detail: 'Le texte est obligatoire.'
        });

    }

    const optionalValues = {
        response_time_ms,
        typed_chars,
        pasted_chars
    };

    for (
        const [name, value]
        of Object.entries(optionalValues)
    ) {

        if (
            value !== undefined &&
            (
                !Number.isInteger(value) ||
                value < 0
            )
        ) {

            return res.status(422).json({
                detail: `${name} doit être un entier positif ou nul.`
            });

        }

    }

    session.answers.push({
        text: text.trim()
    });

    session.turn += 1;

    console.log(
        '[MESSAGE]',
        session_id,
        `Tour ${session.turn}/${session.maxTurns}`
    );

    // Valeurs fictives pour tester l'interface uniquement.

    session.suspicion = Math.min(
        0.9,
        Math.max(
            0.1,
            0.5 + Math.sin(session.turn) * 0.25
        )
    );

    // Simulation du temps de traitement de l'IA.

    await new Promise(resolve =>
        setTimeout(resolve, 1200)
    );


    // Fin automatique de l'enquete

    if (session.turn >= session.maxTurns) {

        session.finished = true;
        session.phase = 'verdict';

        const result = createReport(session);

        session.report = result.report;
        session.finalGif = result.gif;

        return res.json({
            session_id,

            reply:
                "Notre enquête est terminée. " +
                "Voici votre dossier confidentiel de simulation.",

            gif_state: result.gif,

            phase: 'verdict',

            turn: session.turn,

            finished: true,

            suspicion: session.suspicion,

            report: result.report
        });

    }


    // Choix du GIF suivant

    let gifState =
        gifStates[session.turn % gifStates.length];

    const answer = text.toLowerCase();

    // Commandes reservees aux tests du frontend

    if (answer === 'test-rire') {
        gifState = 'laughing';
    }

    if (answer === 'test-doute') {
        gifState = 'thinking';
    }

    if (answer === 'test-idee') {
        gifState = 'have_idea';
    }

    if (answer === 'test-normal') {
        gifState = 'searching';
    }

    session.phase = 'question';

    const question = questions[session.turn];

    return res.json({
        session_id,

        reply: question,

        question,

        gif_state: gifState,

        phase: 'question',

        turn: session.turn,

        finished: false,

        suspicion: session.suspicion
    });

});


// Quitter sans verdict

app.post('/quit', (req, res) => {

    const { session_id } = req.body || {};

    const session = sessions.get(session_id);

    if (!session) {

        return res.status(404).json({
            detail: 'Session introuvable.'
        });

    }

    if (session.finished) {

        return res.status(409).json({
            detail: 'Cette enquête est déjà terminée.'
        });

    }

    session.finished = true;
    session.phase = 'quit';
    session.finalGif = 'quit';

    session.report = null;

    console.log('[QUIT]', session_id);

    res.json({
        session_id,

        reply:
            "Très bien, nous arrêterons ici. " +
            "Merci pour votre visite !",

        gif_state: 'quit',

        phase: 'quit',

        turn: session.turn,

        finished: true,

        suspicion: session.suspicion,

        report: null
    });

});


// Erreur de route

app.use((req, res) => {

    res.status(404).json({
        detail: 'Route introuvable.'
    });

});


// Demarrage

app.listen(PORT, '127.0.0.1', () => {

    console.log('');
    console.log('================================');
    console.log(' INSPECTEUR TURING - SIMULATION ');
    console.log('================================');
    console.log(`API : http://127.0.0.1:${PORT}`);
    console.log('POST /start');
    console.log('POST /message');
    console.log('POST /quit');
    console.log('MODE : SIMULATION LOCALE');
    console.log('================================');

});


