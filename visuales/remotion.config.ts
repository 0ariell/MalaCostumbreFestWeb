// Configuración de render de los visuales de Mala Costumbre.
// Doc: https://www.remotion.dev/docs/config
import {Config} from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setCodec('h264');
Config.setCrf(16); // alta calidad para pantallas grandes (más bajo = mejor y más pesado)
Config.setPixelFormat('yuv420p'); // lo reproduce cualquier controlador de pantallas
Config.setOverwriteOutput(true);
Config.setConcurrency(4);
