
import 'dotenv/config';

import {

    startTuring,

    sendTuringMessage,

    quitTuring

} from '../services/turingAdapter.js';


async function runTests() {

    console.log('================================');
    console.log(' TEST ADAPTATEUR TURING ');
    console.log('================================');


    // Test de demarrage

    const session = await startTuring();

    console.log('Session :', session.session_id);

    console.log('Question :', session.reply);

    console.log('GIF :', session.gif_state);

    console.log('[OK] Demarrage');


    // Test du message

    const response = await sendTuringMessage(

        session.session_id,

        'test-rire',

        {

            response_time_ms: 4500,

            typed_chars: 9,

            pasted_chars: 0

        }

    );

    console.log('Reponse :', response.reply);

    console.log('GIF :', response.gif_state);

    if (response.gif_state !== 'laughing') {

        throw new Error('GIF inattendu.');

    }

    console.log('[OK] Envoi du message');


    // Test abandon

    const result = await quitTuring(
        session.session_id
    );

    if (
        !result.finished ||
        result.phase !== 'quit' ||
        result.report !== null
    ) {

        throw new Error('Abandon invalide.');

    }

    console.log('[OK] Abandon sans verdict');


    // Test session inexistante

    try {

        await sendTuringMessage(

            'session-inexistante',

            'Bonjour'

        );

        throw new Error('Erreur 404 attendue.');

    } catch (error) {

        if (error.status !== 404) {

            throw error;

        }

        console.log('[OK] Gestion erreur 404');

    }

    console.log('================================');

    console.log(' TOUS LES TESTS ONT REUSSI ');

    console.log('================================');

}


runTests().catch(error => {

    console.error('[ERREUR]', error.message);

    process.exitCode = 1;

});
