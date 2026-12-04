
import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

export default function TimeTravel() {

    const [year, setYear] = useState(2046);

    const [progress, setProgress] = useState(0);

    const reducedMotion = useReducedMotion();

    useEffect(() => {

        if (reducedMotion) return;

        const start = performance.now();

        const duration = 1800;

        let frame;

        function animate(now) {

            const elapsed = now - start;

            const ratio = Math.min(
                elapsed / duration,
                1
            );

            const eased = 1 - Math.pow(1 - ratio, 3);

            setYear(
                Math.round(2046 - eased * 20)
            );

            setProgress(eased * 100);

            if (ratio < 1) {

                frame = requestAnimationFrame(animate);

            }

        }

        frame = requestAnimationFrame(animate);

        return () => cancelAnimationFrame(frame);

    }, [reducedMotion]);

    const displayedYear = reducedMotion ? 2026 : year;

    const displayedProgress = reducedMotion
        ? 100
        : progress;

    return (

        <motion.div

            className="time-travel"

            role="status"

            aria-label="Retour temporel de 2046 vers 2026"

            initial={{ opacity: 0 }}

            animate={{ opacity: 1 }}

            exit={{ opacity: 0 }}

            transition={{
                duration: reducedMotion ? 0 : 0.35
            }}

        >

            <div className="travel-paper">

                <div className="travel-heading">

                    <span>Chronos.</span>

                    <span>Journal de bord</span>

                </div>

                <div className="travel-content">

                    <span className="travel-caption">
                        Retour en cours
                    </span>

                    <div
                        className="travel-year"
                        aria-hidden="true"
                    >
                        {displayedYear}
                        <span>.</span>
                    </div>

                    <div className="travel-route">

                        <span>2046</span>

                        <div className="travel-track">

                            <div
                                className="travel-fill"
                                style={{
                                    width: `${displayedProgress}%`
                                }}
                            />

                        </div>

                        <span>2026</span>

                    </div>

                    <p className="travel-note">

                        {displayedYear === 2026
                            ? 'Vous voilà de retour.'
                            : 'Ne perdez pas vos souvenirs.'}

                    </p>

                </div>

                <div className="travel-footer">

                    <span>Terre</span>

                    <span>20 ans plus tôt</span>

                </div>

            </div>

        </motion.div>

    );

}
