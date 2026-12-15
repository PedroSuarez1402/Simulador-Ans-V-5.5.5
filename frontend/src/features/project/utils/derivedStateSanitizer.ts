import {
  ChainProfileResponse,
  ChainRFBudgetResponse,
  PmpBudgetResponse,
  ProfileResponse,
  RFBudgetResponse,
  TopologyMode,
} from '../../../types';
import { getIndexedValue, resolveHopBudgetCandidate } from './designSanitizers';
import { isCorruptedElevationProfile } from './elevationProfileValidator';

export interface SanitizedDerivedState {
  profile: ProfileResponse | null;
  budget: RFBudgetResponse | null;
  hopProfilesByIndex: Record<number, ProfileResponse | null>;
  hopBudgetsByIndex: Record<number, RFBudgetResponse | null>;
  chainProfile: ChainProfileResponse | null;
  chainBudget: ChainRFBudgetResponse | null;
  pmpResults: PmpBudgetResponse | null;
}

const EMPTY_DERIVED_STATE: SanitizedDerivedState = {
  profile: null,
  budget: null,
  hopProfilesByIndex: {},
  hopBudgetsByIndex: {},
  chainProfile: null,
  chainBudget: null,
  pmpResults: null,
};

function sanitizePmpDerivedState(incoming: Record<string, any>): SanitizedDerivedState {
  const rawPmp: PmpBudgetResponse | null =
    incoming.pmpResults && typeof incoming.pmpResults === 'object' ? incoming.pmpResults : null;
  const pmpHasCorrupt =
    rawPmp &&
    Array.isArray(rawPmp.results) &&
    rawPmp.results.some((r) => isCorruptedElevationProfile(r?.profile));
  const cleanActiveProf =
    incoming.profile && !isCorruptedElevationProfile(incoming.profile)
      ? (incoming.profile as ProfileResponse)
      : null;

  return {
    ...EMPTY_DERIVED_STATE,
    profile: pmpHasCorrupt ? null : cleanActiveProf,
    budget: pmpHasCorrupt || !cleanActiveProf ? null : (incoming.budget || null),
    pmpResults: pmpHasCorrupt ? null : rawPmp,
  };
}

export function buildSanitizedDerivedState(
  incoming: Record<string, any>,
  mode: TopologyMode,
  hopsCount: number,
  activeHopIdx: number,
  clearDerived: boolean
): SanitizedDerivedState {
  if (clearDerived) {
    return { ...EMPTY_DERIVED_STATE };
  }

  if (mode === 'PMP') {
    return sanitizePmpDerivedState(incoming);
  }

  const rawHopProfiles =
    incoming.hopProfilesByIndex && typeof incoming.hopProfilesByIndex === 'object'
      ? (incoming.hopProfilesByIndex as Record<string | number, ProfileResponse | null | undefined>)
      : {};
  const rawHopBudgets =
    incoming.hopBudgetsByIndex && typeof incoming.hopBudgetsByIndex === 'object'
      ? (incoming.hopBudgetsByIndex as Record<string | number, RFBudgetResponse | null | undefined>)
      : {};
  const activeIncomingBudget = (incoming.budget as RFBudgetResponse | null | undefined) ?? null;
  const incomingChainBudget = (incoming.chainBudget as ChainRFBudgetResponse | null | undefined) ?? null;

  const cleanHopProfilesByIndex: Record<number, ProfileResponse | null> = {};
  const cleanHopBudgetsByIndex: Record<number, RFBudgetResponse | null> = {};
  let detectedAnyCorruptedHop = false;

  for (let i = 0; i < hopsCount; i++) {
    const candidateProf =
      getIndexedValue(rawHopProfiles, i) ?? (i === activeHopIdx ? (incoming.profile ?? null) : null);

    if (candidateProf) {
      if (isCorruptedElevationProfile(candidateProf)) {
        detectedAnyCorruptedHop = true;
      } else {
        cleanHopProfilesByIndex[i] = candidateProf;
        const candidateBudget = resolveHopBudgetCandidate(
          i,
          activeHopIdx,
          activeIncomingBudget,
          rawHopBudgets,
          incomingChainBudget
        );
        if (candidateBudget && typeof candidateBudget === 'object') {
          cleanHopBudgetsByIndex[i] = candidateBudget;
        }
      }
    }
  }

  const rawChainProf: ChainProfileResponse | null =
    incoming.chainProfile && typeof incoming.chainProfile === 'object' ? incoming.chainProfile : null;
  const chainHasCorruptOrIncomplete =
    !rawChainProf ||
    detectedAnyCorruptedHop ||
    !Array.isArray(rawChainProf.hops) ||
    rawChainProf.hops.length !== hopsCount ||
    rawChainProf.hops.some((h) => isCorruptedElevationProfile(h?.profile));

  const cleanActiveProfile = cleanHopProfilesByIndex[activeHopIdx] ?? null;
  const cleanActiveBudget = cleanActiveProfile ? (cleanHopBudgetsByIndex[activeHopIdx] ?? null) : null;

  return {
    profile: cleanActiveProfile,
    budget: cleanActiveBudget,
    hopProfilesByIndex: cleanHopProfilesByIndex,
    hopBudgetsByIndex: cleanHopBudgetsByIndex,
    chainProfile: chainHasCorruptOrIncomplete ? null : rawChainProf,
    chainBudget: chainHasCorruptOrIncomplete ? null : incomingChainBudget,
    pmpResults: null,
  };
}
