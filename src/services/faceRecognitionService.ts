import * as faceapi from 'face-api.js';

const MODEL_URL = '/models';

let modelsLoaded = false;
let loadingPromise: Promise<void> | null = null;

export const loadModels = async () => {
  if (modelsLoaded) return;
  if (loadingPromise) return loadingPromise;
  
  loadingPromise = (async () => {
    try {
      // Try local first
      try {
        await Promise.race([
          Promise.all([
            faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
            faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
            faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
          ]),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Local timeout')), 5000))
        ]);
        console.log('Face-api models loaded from local /models');
      } catch (e) {
        console.warn('Local models failed or not found, falling back to CDN...', e);
        // Try a different CDN if the first one fails
        const CDN_URLS = [
          'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights',
          'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights',
          'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/',
          'https://vladmandic.github.io/face-api/model/'
        ];
        
        let loaded = false;
        for (const url of CDN_URLS) {
          try {
            console.log(`Trying to load models from: ${url}`);
            // Clean URL to ensure it ends with / if it's a directory
            const baseUrl = url.endsWith('/') ? url : `${url}/`;
            
            await Promise.race([
              Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(baseUrl),
                faceapi.nets.faceLandmark68Net.loadFromUri(baseUrl),
                faceapi.nets.faceRecognitionNet.loadFromUri(baseUrl),
              ]),
              new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout loading from ${url}`)), 20000))
            ]);
            console.log(`Face-api models loaded successfully from: ${url}`);
            loaded = true;
            break;
          } catch (err) {
            console.warn(`Failed to load from ${url}:`, err);
          }
        }
        
        if (!loaded) {
          throw new Error('Could not load face-api models from any source');
        }
      }
      modelsLoaded = true;
    } catch (error) {
      console.error('Error loading face-api models:', error);
      loadingPromise = null;
      throw error;
    }
  })();

  return loadingPromise;
};

export const getFaceDescriptor = async (element: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) => {
  if (!modelsLoaded) await loadModels();
  
  const detection = await faceapi
    .detectSingleFace(element as any, new faceapi.TinyFaceDetectorOptions({
      inputSize: 320, // Crisp resolution for high accuracy facial landmarks
      scoreThreshold: 0.5 // Require clear face detection without background noise
    }))
    .withFaceLandmarks()
    .withFaceDescriptor();
    
  return detection;
};

export const compareFaces = (descriptor1: Float32Array, descriptor2: Float32Array) => {
  if (descriptor1.length !== descriptor2.length) {
    console.warn("Cannot compare faces: descriptors have different lengths", descriptor1.length, descriptor2.length);
    return false;
  }
  const distance = faceapi.euclideanDistance(descriptor1, descriptor2);
  return distance < 0.44; // Strict high-precision threshold to avoid false positives
};

export const createFaceMatcher = (labeledDescriptors: faceapi.LabeledFaceDescriptors[]) => {
  // Ensure all descriptors are valid before creating matcher
  const validDescriptors = labeledDescriptors.filter(ld => 
    ld.descriptors.every(d => d.length === 128)
  );
  return new faceapi.FaceMatcher(validDescriptors, 0.44); // Strict threshold (0.44) eliminates cross-student misidentifications
};

// --- Production Backend Integration ---

export const enrollFaceOnBackend = async (studentId: string, imageBase64: string) => {
  try {
    const response = await fetch('/api/face/enroll', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId, image: imageBase64 }),
    });
    return await response.json();
  } catch (error) {
    console.error('Error enrolling face on backend:', error);
    throw error;
  }
};

export const verifyFaceOnBackend = async (imageBase64: string, tenantId?: string) => {
  try {
    const response = await fetch('/api/face/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: imageBase64, tenantId }),
    });
    return await response.json();
  } catch (error) {
    console.error('Error verifying face on backend:', error);
    throw error;
  }
};
