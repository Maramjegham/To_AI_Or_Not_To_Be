
import { motion } from 'framer-motion';

export default function ChatMessage({
    role,
    text
}) {

    const visitor = role === 'visitor';

    return (

        <motion.article

            initial={{ opacity: 0, y: 8 }}

            animate={{ opacity: 1, y: 0 }}

            transition={{ duration: 0.2 }}

            className={
                `chat-message ${
                    visitor ? 'visitor' : 'bean'
                }`
            }

        >

            <span className="message-name">

                {visitor ? 'VOUS' : 'BEAN'}

            </span>

            <p>{text}</p>

        </motion.article>

    );

}
