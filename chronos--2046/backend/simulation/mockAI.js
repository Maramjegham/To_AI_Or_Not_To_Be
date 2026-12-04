
import http from 'node:http';

const PORT = 6000;

const server = http.createServer(async (req, res) => {

    res.setHeader(
        'Content-Type',
        'application/json; charset=utf-8'
    );

    if (
        req.method !== 'POST' ||
        req.url !== '/analyze'
    ) {

        res.writeHead(404);

        res.end(JSON.stringify({
            error: 'Route introuvable'
        }));

        return;
    }

    try {

        let body = '';

        for await (const chunk of req) {

            body += chunk;

            if (body.length > 100000) {
                res.writeHead(413);
                res.end();
                return;
            }

        }

        const data = JSON.parse(body);

        const lastAnswer = String(
            data.messages?.at(-1)?.content || ''
        ).toLowerCase();

        // Delai pour observer le GIF examiner

        await new Promise(resolve =>
            setTimeout(resolve, 1800)
        );

        let result;

        if (data.final) {

            let conclusion = 'Origine indéterminée';

            if (lastAnswer.includes('test-humain')) {
                conclusion = 'Humain probable';
            }

            if (lastAnswer.includes('test-ia')) {
                conclusion = 'IA probable';
            }

            result = {

                verdict: {

                    conclusion,

                    explanation:
                        'Résultat artificiel destiné uniquement au test des animations.',

                    indicators: [
                        'Simulation technique'
                    ],

                    uncertainties: [
                        'Ce résultat ne détermine pas une identité réelle.'
                    ]

                }

            };

        } else {

            let reaction = 'start';

            let question =
                'Racontez-moi un autre souvenir de 2046.';

            if (lastAnswer.includes('test-rire')) {

                reaction = 'laugh';

                question =
                    'Ah ah ! Voilà une histoire amusante. Continuez !';

            } else if (
                lastAnswer.includes('test-doute')
            ) {

                reaction = 'doubt';

                question =
                    'Hmm... Je ne suis pas convaincu. Expliquez-moi davantage.';

            }

            result = {
                question,
                reaction
            };

        }

        console.log(
            'Etape :',
            data.exchanges,
            '| Reaction :',
            result.reaction ||
            result.verdict?.conclusion
        );

        res.writeHead(200);
        res.end(JSON.stringify(result));

    } catch {

        res.writeHead(400);

        res.end(JSON.stringify({
            error: 'Requete invalide'
        }));

    }

});

server.listen(PORT, '127.0.0.1', () => {

    console.log('================================');
    console.log('SIMULATION IA - CHRONOS');
    console.log('http://127.0.0.1:6000/analyze');
    console.log('================================');

});
