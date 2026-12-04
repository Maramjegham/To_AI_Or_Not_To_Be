
import {
    useEffect,
    useRef,
    useState
} from 'react';

import {
    Volume2,
    VolumeX
} from 'lucide-react';


// Niveau sonore general

const VOLUME = 0.25;


// Creation des effets sonores

function playNote(context, frequency, delay = 0) {

    if (context.state !== 'running') return;

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    const start = context.currentTime + delay;

    oscillator.type = 'sine';

    oscillator.frequency.setValueAtTime(
        frequency,
        start
    );

    gain.gain.setValueAtTime(
        0.001,
        start
    );

    gain.gain.exponentialRampToValueAtTime(
        VOLUME,
        start + 0.08
    );

    gain.gain.exponentialRampToValueAtTime(
        0.001,
        start + 0.85
    );

    oscillator.connect(gain);

    gain.connect(context.destination);

    oscillator.start(start);

    oscillator.stop(start + 0.9);

    oscillator.onended = () => {

        oscillator.disconnect();

        gain.disconnect();

    };

}


// Activation audio

function unlockAudio(contextRef) {

    const AudioContext =
        window.AudioContext ||
        window.webkitAudioContext;

    if (!AudioContext) return;

    try {

        if (!contextRef.current) {

            contextRef.current = new AudioContext();

        }

        if (contextRef.current.state === 'suspended') {

            contextRef.current.resume().catch(() => {});

        }

    } catch {

        // Le site continue meme sans audio.

    }

}


export default function SoundControl({
    progress = 0,
    travelling = false,
    finished = false
}) {

    // Son active par defaut

    const [enabled, setEnabled] = useState(true);

    const contextRef = useRef(null);

    const previousProgress = useRef(progress);

    const previousTravel = useRef(travelling);

    const previousFinished = useRef(finished);


    // Activation au premier clic du visiteur

    useEffect(() => {

        if (!enabled) return;

        function handleInteraction(event) {

            if (
                event.target.closest?.('.sound-control')
            ) {

                return;

            }

            unlockAudio(contextRef);

        }

        window.addEventListener(
            'click',
            handleInteraction,
            true
        );

        window.addEventListener(
            'keydown',
            handleInteraction,
            true
        );

        return () => {

            window.removeEventListener(
                'click',
                handleInteraction,
                true
            );

            window.removeEventListener(
                'keydown',
                handleInteraction,
                true
            );

        };

    }, [enabled]);


    // Activer ou desactiver le son

    function toggleSound() {

        if (enabled) {

            const context = contextRef.current;

            contextRef.current = null;

            if (context) {

                context.close().catch(() => {});

            }

            setEnabled(false);

        } else {

            setEnabled(true);

            unlockAudio(contextRef);

        }

    }


    // Effets sonores automatiques

    useEffect(() => {

        const increased =
            progress > previousProgress.current;

        const journeyStarted =
            travelling && !previousTravel.current;

        const justFinished =
            finished && !previousFinished.current;

        previousProgress.current = progress;

        previousTravel.current = travelling;

        previousFinished.current = finished;

        const context = contextRef.current;

        if (!enabled || !context) return;

        if (
            !journeyStarted &&
            !increased &&
            !justFinished
        ) {

            return;

        }

        async function playEffect() {

            if (context.state === 'suspended') {

                await context.resume();

            }

            if (
                contextRef.current !== context ||
                context.state !== 'running'
            ) {

                return;

            }


            // Effet du voyage temporel

            if (journeyStarted) {

                playNote(context, 659.25);

                playNote(context, 523.25, 0.18);

                playNote(context, 392, 0.36);

                playNote(context, 261.63, 0.54);

            }


            // Effet du verdict final

            if (justFinished) {

                playNote(context, 261.63);

                playNote(context, 329.63, 0.15);

                playNote(context, 392, 0.30);

                playNote(context, 523.25, 0.50);

            } else if (increased) {


                // Effet du nouveau souvenir

                playNote(context, 440);

                playNote(context, 587.33, 0.12);

            }

        }

        playEffect().catch(() => {});

    }, [enabled, progress, travelling, finished]);


    // Nettoyage audio

    useEffect(() => {

        return () => {

            if (contextRef.current) {

                contextRef.current.close().catch(() => {});

                contextRef.current = null;

            }

        };

    }, []);


    // Bouton sonore

    return (

        <button

            type="button"

            className="sound-control"

            onClick={toggleSound}

            aria-pressed={enabled}

            aria-label={
                enabled
                    ? 'Désactiver les sons'
                    : 'Activer les sons'
            }

            title={
                enabled
                    ? 'Son activé'
                    : 'Son désactivé'
            }

        >

            {enabled

                ? <Volume2 size={19} />

                : <VolumeX size={19} />

            }

        </button>

    );

}

