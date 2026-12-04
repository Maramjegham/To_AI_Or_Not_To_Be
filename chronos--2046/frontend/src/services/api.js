const API_URL = (
    import.meta.env.VITE_API_URL ||
    'http://127.0.0.1:5000/api'
).replace(/\/+$/, '');

export class ApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

export async function apiRequest(endpoint, options = {}) {
    let response;

    try {
        response = await fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
                ...options.headers
            },
            signal: options.signal || AbortSignal.timeout(45000)
        });

    } catch (error) {
        if (
            error.name === 'TimeoutError' ||
            error.name === 'AbortError'
        ) {
            throw new ApiError(
                'Le détective met trop de temps à répondre.',
                504
            );
        }

        throw new ApiError(
            'Impossible de contacter le serveur. Vérifiez la connexion.',
            503
        );
    }

    let result;

    try {
        result = await response.json();
    } catch {
        throw new ApiError(
            response.status === 429
                ? 'Trop de requêtes. Réessayez dans un instant.'
                : 'Le serveur a retourné une réponse invalide.',
            response.status
        );
    }

    if (!response.ok || result.success === false) {
        throw new ApiError(
            result.message || 'Une erreur est survenue.',
            response.status
        );
    }

    return result.data ?? result;
}

export default apiRequest;
