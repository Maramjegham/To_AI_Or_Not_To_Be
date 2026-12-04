const animations = {
    // Ancien moteur

    start: 'debutconv.gif',
    examining: 'examiner.gif',
    doubt: 'douter.gif',
    human: 'detect-humain.gif',
    ai: 'detect-ia.gif',
    laugh: 'rire.gif',

    // Nouveau moteur Turing

    searching: 'debutconv.gif',
    thinking: 'douter.gif',
    have_idea: 'examiner.gif',
    laughing: 'rire.gif',
    verdict_ai: 'detect-ia.gif',
    verdict_human: 'detect-humain.gif',
    uncertain: 'douter.gif',
    quit: 'debutconv.gif'
};


export default function DetectiveAvatar({
    reaction = 'start'
}) {

    const gif =
        animations[reaction] ||
        animations.searching;

    return (

        <div
            className="scene-background"
            aria-hidden="true"
        >

            <img

                key={gif}

                src={`${import.meta.env.BASE_URL}gifs/${gif}`}

                alt=""

                draggable={false}

            />

            <div className="scene-filter" />

        </div>

    );

}
