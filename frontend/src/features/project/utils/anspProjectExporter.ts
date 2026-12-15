import {
  AnsProjectFile,
  ChainProfileResponse,
  ChainRFBudgetResponse,
  PmpBudgetResponse,
  ProfileResponse,
  RFBudgetResponse,
} from '../../../types';
import {
  buildDefaultProjectName,
  DesignStateSource,
  extractPureDesignPayload,
} from './cloudDesignSerializer';
import { DEFAULT_PROJECT_SCHEMA_VERSION } from './designDefaults';
import { getIndexedValue, resolveHopBudgetCandidate } from './designSanitizers';
import { isCorruptedElevationProfile } from './elevationProfileValidator';

export type AnspExportStateSource = DesignStateSource & {
  profile?: ProfileResponse | null;
  budget?: RFBudgetResponse | null;
  chainProfile?: ChainProfileResponse | null;
  chainBudget?: ChainRFBudgetResponse | null;
  pmpResults?: PmpBudgetResponse | null;
  hopProfilesByIndex?: Record<number, ProfileResponse | null>;
  hopBudgetsByIndex?: Record<number, RFBudgetResponse | null>;
};

function selectValidHopProfile(
  hopIndex: number,
  activeIdx: number,
  state: AnspExportStateSource,
  rawProfiles: Record<string | number, ProfileResponse | null | undefined>
): ProfileResponse | null {
  const activeProfCandidate =
    hopIndex === activeIdx && state.profile && !isCorruptedElevationProfile(state.profile)
      ? state.profile
      : null;
  if (activeProfCandidate) return activeProfCandidate;

  const mapProfCandidate = getIndexedValue(rawProfiles, hopIndex);
  if (mapProfCandidate && !isCorruptedElevationProfile(mapProfCandidate)) {
    return mapProfCandidate;
  }

  const chainProfCandidate =
    state.chainProfile?.hops?.find((h) => Number(h?.hop_index) === hopIndex)?.profile ?? null;
  if (chainProfCandidate && !isCorruptedElevationProfile(chainProfCandidate)) {
    return chainProfCandidate;
  }

  return null;
}

/** Construye un archivo `.ansp` portátil conservando todos los saltos `0..N-1` válidos calculados. */
export function buildAnspProjectFile(
  state: AnspExportStateSource,
  customProjectName?: string
): AnsProjectFile {
  const pureDesign = extractPureDesignPayload(state);
  const projectName = (customProjectName || buildDefaultProjectName(state)).trim();
  const activeIdx = Math.max(0, Number(state.activeHopIndex) || 0);
  const hopsCount = Array.isArray(pureDesign.hops) ? pureDesign.hops.length : 0;

  const exportedHopProfiles: Record<number, ProfileResponse | null> = {};
  const exportedHopBudgets: Record<number, RFBudgetResponse | null> = {};

  if (pureDesign.topologyMode !== 'PMP') {
    const rawProfiles =
      state.hopProfilesByIndex && typeof state.hopProfilesByIndex === 'object'
        ? state.hopProfilesByIndex
        : {};
    const rawBudgets =
      state.hopBudgetsByIndex && typeof state.hopBudgetsByIndex === 'object'
        ? state.hopBudgetsByIndex
        : {};

    for (let i = 0; i < hopsCount; i++) {
      const chosenProf = selectValidHopProfile(i, activeIdx, state, rawProfiles);
      if (chosenProf) {
        exportedHopProfiles[i] = chosenProf;
        const chosenBudget = resolveHopBudgetCandidate(
          i,
          activeIdx,
          state.budget,
          rawBudgets,
          state.chainBudget
        );
        if (chosenBudget) {
          exportedHopBudgets[i] = chosenBudget;
        }
      }
    }
  }

  const activeExportProfile =
    pureDesign.topologyMode === 'PMP'
      ? state.profile && !isCorruptedElevationProfile(state.profile)
        ? state.profile
        : null
      : (exportedHopProfiles[activeIdx] ?? null);
  const activeExportBudget = activeExportProfile
    ? pureDesign.topologyMode === 'PMP'
      ? (state.budget ?? null)
      : (exportedHopBudgets[activeIdx] ?? state.budget ?? null)
    : null;

  const chainHasCorrupt =
    state.chainProfile?.hops?.some((h) => isCorruptedElevationProfile(h?.profile)) ?? false;

  return {
    format: 'ANSLINKS_PROJECT',
    version: DEFAULT_PROJECT_SCHEMA_VERSION,
    saved_at: new Date().toISOString(),
    project_name: projectName,
    state: {
      ...(pureDesign as unknown as AnsProjectFile['state']),
      profile: activeExportProfile,
      budget: activeExportBudget,
      chainProfile: chainHasCorrupt ? null : (state.chainProfile ?? null),
      chainBudget: chainHasCorrupt ? null : (state.chainBudget ?? null),
      pmpResults: state.pmpResults ?? null,
      hopProfilesByIndex: exportedHopProfiles,
      hopBudgetsByIndex: exportedHopBudgets,
    },
  };
}
