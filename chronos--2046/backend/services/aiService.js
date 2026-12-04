
const questions = [

    "Ah, vous voilà ! Vingt ans de retard... Racontez-moi comment vous vous êtes retrouvé en 2046.",

    "Parlons sérieusement. Quelle invention ou découverte scientifique vous a le plus surpris en 2046 ?",

    "Et cette découverte, qu'a-t-elle réellement changé dans la vie des gens ? Donnez-moi un exemple.",

    "Comparez votre quotidien en 2026 avec celui que vous avez découvert en 2046. Qu'est-ce qui vous a le plus étonné ?",

    "Fermez les yeux un instant. Quel petit détail, quelle sensation ou quelle rencontre de ce voyage vous revient en mémoire ?",

    "Vos souvenirs commencent à disparaître. Si vous ne pouviez laisser qu'un seul témoignage aux générations futures, lequel choisiriez-vous ?"

];

export const MAX_ANSWERS = 6;

export const FIRST_QUESTION = questions[0];


function demoReaction(answer, exchanges) {

    const text = answer.trim();

    if (text.length < 20) {

        return "Vingt ans dans le futur et seulement quelques mots ? Vous voyagez léger !";

    }

    if (text.length > 200) {

        return "Attendez, attendez... Mon carnet n'a pas encore inventé les pages infinies.";

    }

    if (text.includes('?')) {

        return "Tiens donc ! C'est moi le détective, normalement.";

    }

    const reactions = [

        "Je note. Enfin, si mon stylo date bien de 2026.",

        "En 2046, j'espère au moins qu'ils ont inventé les chaussettes qui ne disparaissent pas.",

        "Voilà qui mérite une place dans nos archives.",

        "Curieux... Teddy semble convaincu. Moi, pas encore.",

        "Gardons ce souvenir avant qu'il ne disparaisse."

    ];

    return reactions[
        (exchanges - 1) % reactions.length
    ];

}


export async function analyzeConversation(
    messages,
    exchanges
) {

    // Connexion au moteur IA de l'equipe

    if (process.env.AI_API_URL) {

        const response = await fetch(
            process.env.AI_API_URL,
            {
                method: 'POST',

                headers: {
                    'Content-Type': 'application/json',

                    ...(process.env.AI_API_KEY
                        ? {
                            Authorization:
                                `Bearer ${process.env.AI_API_KEY}`
                        }
                        : {})
                },

                signal: AbortSignal.timeout(15000),

                body: JSON.stringify({
                    messages,
                    exchanges,
                    maxAnswers: MAX_ANSWERS,
                    final: exchanges >= MAX_ANSWERS
                })
            }
        );

        if (!response.ok) {

            throw new Error(
                'Le moteur IA est indisponible.'
            );

        }

        const result = await response.json();

        if (exchanges >= MAX_ANSWERS) {

            const verdict = result.verdict;

            if (
                !verdict ||
                typeof verdict.conclusion !== 'string' ||
                typeof verdict.explanation !== 'string' ||
                !Array.isArray(verdict.indicators) ||
                !verdict.indicators.every(
                    x => typeof x === 'string'
                ) ||
                !Array.isArray(verdict.uncertainties) ||
                !verdict.uncertainties.every(
                    x => typeof x === 'string'
                ) ||
                verdict.uncertainties.length === 0
            ) {

                throw new Error(
                    'Verdict IA invalide.'
                );

            }

            return {

                question: null,

                verdict: {

                    title: 'Rapport de Bean',

                    conclusion: verdict.conclusion,

                    explanation: verdict.explanation,

                    indicators: verdict.indicators,

                    uncertainties: verdict.uncertainties,

                    simulated: false

                }

            };

        }

        if (
            typeof result.question !== 'string' ||
            !result.question.trim()
        ) {

            throw new Error(
                'Question IA invalide.'
            );

        }

        return {

            question: result.question,

            verdict: null

        };

    }


    // Mode demonstration

    if (exchanges >= MAX_ANSWERS) {

        return {

            question: null,

            verdict: {

                title: 'Carnet de retour',

                conclusion: 'Origine indéterminée',

                explanation:
                    "Bean a recueilli vos six réponses. Votre carnet peut désormais conserver une trace de votre voyage imaginaire en 2046. Le moteur IA n'étant pas connecté, votre identité reste indéterminée.",

                indicators: [],

                uncertainties: [

                    "Aucune analyse réelle par IA n'a été effectuée.",

                    "Les événements de 2046 relèvent de la fiction prospective.",

                    "Un témoignage écrit ne constitue pas une preuve d'identité."

                ],

                simulated: true

            }

        };

    }


    const lastAnswer =
        messages[messages.length - 1]?.content || '';

    const reaction = demoReaction(
        lastAnswer,
        exchanges
    );

    return {

        question:
            `${reaction}\n\n${questions[exchanges]}`,

        verdict: null

    };

}
