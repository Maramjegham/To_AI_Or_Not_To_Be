import { useState } from 'react';
import { motion } from 'framer-motion';

import {
    RotateCcw,
    ChevronDown,
    Fingerprint,
    Bot,
    ScanFace
} from 'lucide-react';

function EvidenceSection({ title, items }) {

    if (!Array.isArray(items) || !items.length) {
        return null;
    }

    return (
        <section>
            <h3>{title}</h3>

            <ul>
                {items.map((item, index) => (
                    <li key={index}>
                        {typeof item === 'string'
                            ? item
                            : JSON.stringify(item)}
                    </li>
                ))}
            </ul>
        </section>
    );
}

export default function Verdict({
    verdict,
    report,
    mode,
    gifState,
    exchanges = 0,
    onReset
}) {

    const [expanded, setExpanded] = useState(false);

    const data = report || verdict;

    if (!data) return null;

    const simulated =
        mode === 'demo' ||
        mode === 'simulation' ||
        verdict?.simulated === true;

    const conclusion =
        data.verdict_label ||
        verdict?.conclusion ||
        'Origine indéterminée';

    let result = 'uncertain';

    if (gifState === 'verdict_human') {
        result = 'human';
    } else if (gifState === 'verdict_ai') {
        result = 'ai';
    } else if (!simulated) {

        const label = conclusion.toLowerCase();

        if (label === 'humain probable') {
            result = 'human';
        }

        if (label === 'ia probable') {
            result = 'ai';
        }
    }

    const Icon =
        result === 'human'
            ? Fingerprint
            : result === 'ai'
                ? Bot
                : ScanFace;

    const indicators =
        data.main_evidence ||
        data.indicators ||
        [];

    const contradictions =
        data.contradictory_evidence || [];

    const limitations =
        data.limitations ||
        data.uncertainties ||
        [];

    return (

        <motion.article
            className={`final-report ${result}`}
            initial={{ opacity: 0, x: -15 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35 }}
        >

            <div className="report-top">

                <span>BEAN / 2026</span>

                <span>
                    {String(exchanges).padStart(2, '0')}.
                    {String(exchanges).padStart(2, '0')}
                </span>

            </div>

            <div className="report-symbol">
                <Icon size={24} strokeWidth={1.5} />
            </div>

            <span className="report-caption">
                Dossier confidentiel
            </span>

            <h2>{conclusion}</h2>

            {simulated && (
                <p className="report-demo">
                    Simulation — aucune analyse réelle.
                </p>
            )}

            {data.confidence_text && (
                <p className="report-confidence">
                    {data.confidence_text}
                </p>
            )}

            <p className="report-description">
                {data.headline ||
                    data.explanation ||
                    'Analyse terminée.'}
            </p>

            <button
                type="button"
                className="report-details"
                onClick={() =>
                    setExpanded(previous => !previous)
                }
                aria-expanded={expanded}
                aria-controls="report-analysis"
            >

                Détails de l'analyse

                <ChevronDown
                    size={17}
                    className={expanded ? 'opened' : ''}
                />

            </button>

            {expanded && (

                <div
                    className="report-analysis"
                    id="report-analysis"
                >

                    <EvidenceSection
                        title="Indices principaux"
                        items={indicators}
                    />

                    <EvidenceSection
                        title="Indices contradictoires"
                        items={contradictions}
                    />

                    <EvidenceSection
                        title="Limites de l'analyse"
                        items={limitations}
                    />

                    {!indicators.length &&
                        !contradictions.length &&
                        !limitations.length &&
                        data.text && (

                        <pre style={{
                            whiteSpace: 'pre-wrap',
                            overflowWrap: 'anywhere',
                            fontFamily: 'inherit'
                        }}>
                            {data.text}
                        </pre>

                    )}

                    {data.punchline && (
                        <p className="report-punchline">
                            {data.punchline}
                        </p>
                    )}

                    <p>
                        Cette analyse recherche des indices
                        associés aux textes générés par IA.
                        Elle ne constitue pas une preuve
                        de l'identité de leur auteur.
                    </p>

                </div>

            )}

            <button
                type="button"
                className="report-restart"
                onClick={onReset}
            >
                <RotateCcw size={16} />
                Nouvelle enquête
            </button>

        </motion.article>

    );
}
