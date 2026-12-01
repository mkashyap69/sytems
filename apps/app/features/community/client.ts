// The community API for screens. Reaches the real client only through the services loader.
import { loadApiClient } from '../services/loader';
import { lazyApi } from './api';

export const community = lazyApi(loadApiClient);
