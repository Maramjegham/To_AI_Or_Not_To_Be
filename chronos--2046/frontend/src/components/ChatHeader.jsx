
import {
    Sun,
    Moon,
    RotateCcw
} from 'lucide-react';

export default function ChatHeader({
    theme,
    onTheme,
    onReset,
    loading
}) {

    return (

        <header className="navigation">

            <div className="wordmark">

                <div>

                    <strong style={{
                        fontSize: '30px',
                        fontStyle: 'italic'
                    }}>
                        chronos.
                    </strong>

                    <span>
                        Carnets de l'humanité
                    </span>

                </div>

            </div>

            <div className="header-dates">

                <span>2006</span>

                <i />

                <strong>2026</strong>

                <i />

                <span>2046</span>

            </div>

            <div className="navigation-actions">

                <button
                    type="button"
                    onClick={onReset}
                    disabled={loading}
                    title="Nouvelle enquête"
                    aria-label="Nouvelle enquête"
                >
                    <RotateCcw size={18} />
                </button>

                <button
                    type="button"
                    onClick={onTheme}
                    title="Changer le thème"
                    aria-label={
                        theme === 'dark'
                            ? 'Activer le mode clair'
                            : 'Activer le mode sombre'
                    }
                >
                    {theme === 'dark'
                        ? <Sun size={20} />
                        : <Moon size={20} />
                    }
                </button>

            </div>

        </header>

    );

}
