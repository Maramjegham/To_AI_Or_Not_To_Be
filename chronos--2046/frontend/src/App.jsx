import SoundControl from './components/SoundControl';
import MemoryBook from './components/MemoryBook';

import {
    useEffect,
    useRef,
    useState,
    lazy,
    Suspense
} from 'react';

import {
    AnimatePresence,
    useReducedMotion
} from 'framer-motion';

import { ArrowUpRight, LogOut } from 'lucide-react';

import ChatHeader from './components/ChatHeader';
import ChatInput from './components/ChatInput';
import ChatMessage from './components/ChatMessage';
import DetectiveAvatar from './components/DetectiveAvatar';
import Verdict from './components/Verdict';
import TimeTravel from './components/TimeTravel';

import useDetective from './hooks/useDetective';

import './styles/chatbot.css';
import './styles/refinement.css';
import './styles/experience.css';
import './styles/travel.css';
import './styles/signature.css';

const EarthScene = lazy(
    () => import('./scenes/EarthScene')
);

export default function App() {

    // Mode sombre par defaut

    const [theme, setTheme] = useState('dark');

    const [travelling, setTravelling] = useState(false);

    const reducedMotion = useReducedMotion();

    const travelTimer = useRef(null);

    const chat = useDetective();

    const bottomRef = useRef(null);

    const exchanges = chat.session?.exchanges || 0;

    const maximum =
        chat.session?.phase === 'verdict'
            ? exchanges
            : (chat.session?.maxAnswers || 6);

    const finished = chat.finished;

    const busy = chat.loading || travelling;


    useEffect(() => {

        document.documentElement.dataset.theme = theme;

        localStorage.setItem('detective-theme', theme);

    }, [theme]);


    useEffect(() => {

        bottomRef.current?.scrollIntoView({
            behavior: 'instant',
            block: 'nearest'
        });

    }, [
        chat.messages,
        chat.loading,
        finished,
        travelling
    ]);


    useEffect(() => {

        return () => clearTimeout(travelTimer.current);

    }, []);


    function toggleTheme() {

        setTheme(previous =>
            previous === 'dark' ? 'light' : 'dark'
        );

    }


    async function beginJourney() {

        if (busy) return;

        if (reducedMotion) {

            await chat.start();

            return;

        }

        setTravelling(true);

        try {

            await Promise.all([

                chat.start(),

                new Promise(resolve => {

                    travelTimer.current = setTimeout(
                        resolve,
                        2100
                    );

                })

            ]);

        } finally {

            clearTimeout(travelTimer.current);

            setTravelling(false);

        }

    }


    return (

        <div className="application">

            <ChatHeader
                theme={theme}
                onTheme={toggleTheme}
                onReset={
                    chat.session && !finished
                        ? chat.quit
                        : chat.reset
                }
                loading={busy}
            />

            <main className="experience">

                <div className="edition-strip">

                    <span>
                        Musée des réussites de l'humanité
                    </span>

                    <span>2006 — 2046</span>

                </div>

                <div className="editorial-layout">

                    <aside className="editorial">

                        <div className="editorial-intro">

                            <span className="editorial-kicker">
                                Retour sur Terre, 2026
                            </span>

                            <h1>
                                Témoin<span>?</span>
                            </h1>

                            <p className="editorial-description">
                                Vingt ans en avance.
                                Quelques minutes pour
                                s'en souvenir.
                            </p>

                        </div>

                        <figure className="earth-figure">

                            <Suspense
                                fallback={
                                    <div className="earth-fallback">
                                        La Terre
                                    </div>
                                }
                            >

                                <EarthScene
                                    progress={exchanges}
                                />

                            </Suspense>

                            <figcaption>
                                Notre seule Terre.
                            </figcaption>

                            <div className="memory-counter">

                                <strong>
                                    {exchanges}/{maximum}
                                </strong>

                                <span>
                                    Souvenirs recueillis
                                </span>

                            </div>

                        </figure>

                        <div className="memory-timeline">

                            <div>

                                <strong>2006</strong>

                                <span>Notre héritage</span>

                            </div>

                            <div className="current-time">

                                <strong>2026</strong>

                                <span>Vous êtes ici</span>

                            </div>

                            <div>

                                <strong>2046</strong>

                                <span>Le voyage</span>

                            </div>

                        </div>

                        <div className="editorial-bottom">

                            <p>
                                Ce serait dommage de perdre
                                vingt ans d'histoire.
                            </p>

                        </div>

                    </aside>


                    <section className="chat-shell">

                        <div className="session-bar">

                            <div className="session-status">

                                <span className="live-dot" />

                                <span>
                                    Un entretien avec Bean
                                </span>

                            </div>

                            <SoundControl
                                progress={exchanges}
                                travelling={travelling}
                                finished={
                                    Boolean(chat.session?.verdict)
                                }
                            />

                            {chat.session && !finished && !travelling && (
    <button
        type="button"
        className="session-exit"
        title="Quitter la discussion"
        disabled={busy}
        onClick={() => {
            if (window.confirm(
                "Voulez-vous quitter la discussion sans verdict ?"
            )) {
                chat.quit();
            }
        }}
    >
        <LogOut size={16} />
        <span>Quitter</span>
    </button>
)}
<span className="session-mode">

                                {travelling
                                    ? 'Retour temporel'
                                    : finished
                                        ? 'Entretien terminé'
                                        : chat.session?.mode === 'simulation'
                                            ? 'Simulation'
                                            : chat.session?.mode === 'demo'
                                                ? 'Démonstration'
                                                : chat.session?.mode === 'ai'
                                                    ? 'IA connectée'
                                                    : '2026'
                                }

                            </span>

                        </div>


                        <section
                            className="chat-scene"
                            aria-busy={busy}
                        >

                            <DetectiveAvatar
                                reaction={chat.reaction}
                            />

                            <AnimatePresence>

                                {travelling && (
                                    <TimeTravel key="travel" />
                                )}

                            </AnimatePresence>


                            {!travelling && (

                                !chat.session ? (

                                    <div className="welcome-screen">

                                        <span className="welcome-index">
                                            Retour de 2046
                                        </span>

                                        <h2>
                                            Alors,<br />
                                            le futur ?
                                        </h2>

                                        <p>
                                            Vous avez vu vingt ans
                                            de découvertes.

                                            Bean aimerait en garder
                                            une trace. Encore faut-il
                                            le convaincre que vous
                                            êtes bien humain.
                                        </p>

                                        <button
                                            className="start-button"
                                            onClick={beginJourney}
                                            disabled={busy}
                                        >

                                            {busy
                                                ? 'Un instant...'
                                                : 'Je me souviens...'
                                            }

                                            <ArrowUpRight size={20} />

                                        </button>

                                    </div>

                                ) : (

                                    <div
                                        className="message-stream"
                                        role="log"
                                        aria-live="polite"
                                    >

                                        {chat.messages.map(
                                            (message, index) => (

                                                <ChatMessage
                                                    key={message.id ?? index}
                                                    role={message.role}
                                                    text={
                                                        message.content ??
                                                        message.text
                                                    }
                                                />

                                            )
                                        )}


                                        {chat.loading && (

                                            <div className="typing">

                                                <i />
                                                <i />
                                                <i />

                                                <span>
                                                    Bean réfléchit...
                                                </span>

                                            </div>

                                        )}


                                        <Verdict
                                            verdict={chat.session.verdict}
                                            report={chat.session.report}
                                            gifState={chat.session.gif_state}
                                            exchanges={exchanges}
                                            mode={chat.session.mode}
                                            onReset={chat.reset}
                                        />

                                        <div ref={bottomRef} />

                                    </div>

                                )

                            )}

                        </section>


                        {chat.error && (

                            <div
                                className="error-message"
                                role="alert"
                            >

                                {chat.error}

                            </div>

                        )}


                        {chat.session &&
                            !finished &&
                            !travelling && (

                            <ChatInput
                                key={`${chat.session.id}-${exchanges}`}
                                questionId={`${chat.session.id}-${exchanges}`}
                                onSend={chat.send}
                                disabled={busy}
                            />

                        )}


                        {chat.session && !travelling && (

                            <div className="turing-session-actions">

                                {chat.session.notice && (

                                    <p className="turing-notice">

                                        {chat.session.notice}

                                        {' '}Les messages et le rapport
                                        sont conservés dans notre base
                                        de données.

                                    </p>

                                )}


                                {!finished ? (

                                    <button
                                        type="button"
                                        className="turing-quit"
                                        onClick={chat.quit}
                                        disabled={busy}
                                    >

                                        Quitter l'entretien

                                    </button>

                                ) : !chat.session.verdict ? (

                                    <button
                                        type="button"
                                        className="turing-quit"
                                        onClick={chat.reset}
                                        disabled={busy}
                                    >

                                        Nouvelle enquête

                                    </button>

                                ) : null}

                            </div>

                        )}


                        <div className="session-progress">

                            <span className="progress-label">
                                Entretien
                            </span>

                            <div
                                className="progress-segments"
                                role="progressbar"
                                aria-label="Progression de l'entretien"
                                aria-valuemin={0}
                                aria-valuemax={maximum}
                                aria-valuenow={exchanges}
                            >

                                {Array.from(

                                    { length: maximum },

                                    (_, index) => (

                                        <div
                                            key={index}
                                            className={
                                                index < exchanges
                                                    ? 'segment completed'
                                                    : 'segment'
                                            }
                                        >

                                            <i />

                                            <span>
                                                {String(index + 1)
                                                    .padStart(2, '0')}
                                            </span>

                                        </div>

                                    )

                                )}

                            </div>

                            <strong className="progress-count">

                                {exchanges}/{maximum}

                            </strong>

                        </div>

                    </section>

                </div>


                <MemoryBook
                    messages={chat.messages}
                    progress={exchanges}
                    maximum={maximum}
                    verdict={chat.session?.verdict}
                    mode={chat.session?.mode}
                />


                <footer className="experience-footer">

                    <span>Chronos, 2026.</span>

                    <span>
                        2046 : un avenir imaginé.
                    </span>

                    <span>
                        Une conversation ne prouve
                        pas une identité.
                    </span>

                </footer>

            </main>

        </div>

    );

}

