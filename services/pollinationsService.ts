
// services/pollinationsService.ts

const API_URL = "https://enter.pollinations.ai";

interface ImageGenOptions {
    prompt: string;
    width?: number;
    height?: number;
    model?: string;
    seed?: number;
}

/**
 * Creates an image by submitting a prompt to the Pollinations API.
 * The function returns a URL to the generated image.
 *
 * @param options The options for image generation.
 * @returns A promise that resolves to the image URL.
 */
export async function createImage(options: ImageGenOptions): Promise<string> {
    const url = `${API_URL}/prompt`;

    const body = {
        prompt: options.prompt,
        width: options.width || 1024,
        height: options.height || 1024,
        model: options.model || 'dall-e-3',
        seed: options.seed || Math.floor(Math.random() * 100000)
    };

    try {
        console.log("Requesting image from Pollinations with body:", body);
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        // The API redirects to the image file, so the response URL is what we need.
        return response.url;

    } catch (error) {
        console.error("Error creating image with Pollinations:", error);
        // Return a fallback image or re-throw the error
        return `https://picsum.photos/${body.width}/${body.height}`;
    }
}
