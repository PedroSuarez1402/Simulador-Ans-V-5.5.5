import { abortActiveCalculationRequests } from '../slices/calculationSlice';
import { abortActivePmpRequest } from '../slices/topologySlice';
import { abortActiveChainRequest } from './chainCalculationRunner';

export const abortAllPendingCalculations = (): void => {
  abortActiveCalculationRequests();
  abortActiveChainRequest();
  abortActivePmpRequest();
};
