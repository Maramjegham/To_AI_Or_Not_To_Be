
import { useState } from 'react';

import {
    BookOpen,
    ChevronDown,
    Printer
} from 'lucide-react';

import { motion, useReducedMotion } from 'framer-motion';

import '../styles/memory-book.css';

export default function MemoryBook({
    messages = [],
    progress = 0,
    maximum = 6,
    verdict,
    mode
}) {

    const [opened, setOpened] = useState(false);

    const reducedMotion = useReducedMotion();

    const memories = messages
        .filter(message =>
            message.role === 'visitor' ||
            message.role === 'user'
        )
        .slice(0, progress);

    const finished = Boolean(verdict);

    const conclusion = (mode === 'demo' || mode === 'simulation')
        ? 'Identité indéterminée'
        : verdict?.conclusion;

    function printMemory() {
        window.print();
    }

    return (

        <section className="memory-book">

            <button
                type="button"
                className="memory-book-toggle"
                onClick={() => setOpened(value => !value)}
                aria-expanded={opened}
                aria-controls="memory-book-content"
            >

                <BookOpen size={24} strokeWidth={1.4} />

                <span className="memory-book-title">

                    <strong>Carnet de retour</strong>

                    <small>
                        {progress} souvenir(s) sur {maximum}
                    </small>

                </span>

                <ChevronDown
                    size={20}
                    className={opened ? 'book-opened' : ''}
                />

            </button>

            <div
                className={
                    `memory-book-content ${opened ? 'is-open' : ''}`
                }
                id="memory-book-content"
            >

                <div className="book-paper">

                    <header className="book-heading">

                        <span>chronos.</span>

                        <span>2006 — 2046</span>

                    </header>

                    <div className="book-introduction">

                        <span>Retour en 2026</span>

                        <h2>Ce dont je me souviens.</h2>

                        <p>
                            Un témoignage de voyage temporel,
                            dans un futur imaginé.
                        </p>

                    </div>

                    <div className="book-entries">

                        {Array.from(
                            { length: maximum },
                            (_, index) => {

                                const memory = memories[index];

                                return (

                                    <motion.article
                                        key={index}
                                        className={
                                            `book-entry ${memory ? 'collected' : 'missing'}`
                                        }
                                        initial={
                                            reducedMotion
                                                ? false
                                                : { opacity: 0 }
                                        }
                                        animate={{ opacity: 1 }}
                                        transition={{
                                            duration: reducedMotion
                                                ? 0
                                                : 0.4
                                        }}
                                    >

                                        <span className="book-entry-number">

                                            {String(index + 1)
                                                .padStart(2, '0')}.

                                        </span>

                                        <div>

                                            <h3>
                                                Souvenir {index + 1}
                                            </h3>

                                            <p>
                                                {memory
                                                    ? (memory.content ?? memory.text)
                                                    : 'Pas encore recueilli.'}
                                            </p>

                                        </div>

                                    </motion.article>

                                );

                            }
                        )}

                    </div>

                    {finished && (

                        <section className="book-verdict">

                            <span>Rapport de Bean</span>

                            <h3>
                                {conclusion || 'Identité indéterminée'}
                            </h3>

                            {(mode === 'demo' || mode === 'simulation') ? (

                                <p>
                                    Entretien réalisé en mode
                                    démonstration. Aucune analyse
                                    réelle par IA n'a été effectuée.
                                </p>

                            ) : (

                                <p>{verdict.explanation}</p>

                            )}

                            <p className="book-disclaimer">
                                Ce verdict ne constitue pas
                                une preuve d'identité.
                            </p>

                            <div className="book-signature">
                                Bean.
                            </div>

                        </section>

                    )}

                    <footer className="book-footer">

                        <span>
                            Témoignage personnel — fiction prospective.
                        </span>

                        <span>CHRONOS</span>

                    </footer>

                </div>

                <div className="book-actions">

                    <p>
                        Votre carnet peut contenir des informations
                        personnelles. Vérifiez-les avant de le partager.
                    </p>

                    <button
                        type="button"
                        onClick={printMemory}
                        disabled={!memories.length}
                    >

                        <Printer size={17} />

                        Conserver en PDF

                    </button>

                </div>

            </div>

        </section>

    );

}

