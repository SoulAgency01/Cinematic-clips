import {Config} from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
// Keep concurrency conservative for 8GB RAM laptops
Config.setConcurrency(2);
