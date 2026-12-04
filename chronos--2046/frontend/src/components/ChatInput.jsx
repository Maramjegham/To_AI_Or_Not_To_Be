import { useState, useRef, useEffect } from 'react';

import {
    ArrowUp,
    LoaderCircle
} from 'lucide-react';


export default function ChatInput({
    onSend,
    disabled = false,
    questionId
}) {

    const [value, setValue] = useState('');

    const [sending, setSending] = useState(false);

    const inputRef = useRef(null);

    const startedAt = useRef(null);

    const pastedChars = useRef(0);

    const typedChars = useRef(0);

    const reliableTyping = useRef(true);

    const busy = disabled || sending;


    // Initialisation pour chaque nouvelle question

    useEffect(() => {

        startedAt.current = performance.now();

        pastedChars.current = 0;

        typedChars.current = 0;

        reliableTyping.current = true;

    }, [questionId]);


    // Mesure des caracteres colles

    function handlePaste(event) {

        if (busy) return;

        const text =
            event.clipboardData.getData('text');

        pastedChars.current += Array.from(text).length;

    }


    // Mesure des insertions de texte

    function handleChange(event) {

        const nextValue = event.target.value;

        const nativeEvent = event.nativeEvent;

        const inputType = nativeEvent.inputType;

        if (
            inputType === 'insertText' &&
            typeof nativeEvent.data === 'string' &&
            !nativeEvent.isComposing
        ) {

            typedChars.current +=
                Array.from(nativeEvent.data).length;

        } else if (

            inputType !== 'insertFromPaste' &&
            !inputType?.startsWith('delete')

        ) {

            // Ne pas inventer une mesure si le
            // navigateur ne permet pas de la verifier.

            reliableTyping.current = false;

        }

        setValue(nextValue);

    }


    // Envoi du message

    async function handleSubmit(event) {

        event.preventDefault();

        const answer = value.trim();

        if (!answer || busy) return;

        const metrics = {

            pasted_chars: pastedChars.current

        };

        if (startedAt.current !== null) {

            metrics.response_time_ms = Math.max(

                0,

                Math.round(
                    performance.now() -
                    startedAt.current
                )

            );

        }

        if (reliableTyping.current) {

            metrics.typed_chars =
                typedChars.current;

        }

        setSending(true);

        try {

            const success = await onSend(

                answer,

                metrics

            );

            if (success) {

                setValue('');

                pastedChars.current = 0;

                typedChars.current = 0;

                reliableTyping.current = true;

            }

        } finally {

            setSending(false);

        }

    }


    // Entree pour envoyer, Shift + Entree
    // pour passer a la ligne.

    function handleKeyDown(event) {

        if (

            event.key === 'Enter' &&

            !event.shiftKey &&

            !event.nativeEvent.isComposing

        ) {

            event.preventDefault();

            if (!busy && value.trim()) {

                event.currentTarget.form?.requestSubmit();

            }

        }

    }


    return (

        <form
            className="composer"
            onSubmit={handleSubmit}
        >

            <div className="composer-field">

                <textarea

                    ref={inputRef}

                    value={value}

                    onChange={handleChange}

                    onPaste={handlePaste}

                    onKeyDown={handleKeyDown}

                    placeholder="Écrivez votre réponse..."

                    maxLength={1500}

                    rows={2}

                    disabled={busy}

                    aria-label="Votre réponse"

                    required

                />

                <button

                    type="submit"

                    className="composer-send"

                    disabled={busy || !value.trim()}

                    aria-label="Envoyer la réponse"

                    title="Envoyer"

                >

                    {busy

                        ? <LoaderCircle size={20} />

                        : <ArrowUp size={22} />

                    }

                </button>

            </div>

            <div className="composer-footer">

                <span>
                    Entrée pour envoyer
                </span>

                <span>
                    {value.length}/1500
                </span>

            </div>

        </form>

    );

}
