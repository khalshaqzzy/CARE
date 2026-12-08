import type { TftOrgUnit } from './tft-monitoring-types';

/*
 * Sample organization for the preview ("Data contoh"). Division and department
 * names follow the Monitoring mockups; sections are numbered. No TFT activity
 * is accountable below Section, so the tree stops there. The
 * units the report form offers (SAMPLE_UNITS) are part of this tree, so
 * simulated reports count toward their unit. Real units will come from CARE's
 * organization data once TFT is mapped to it.
 */
const DIVISIONS: { id: string; name: string; departments: [string, string][] }[] = [
  {
    id: 'div-pad',
    name: 'Plant Administration Div (PAD)',
    departments: [
      ['sample-dept-1', 'Plant GA & S-HE Dept (contoh)'],
      ['dept-pad-2', 'Social Plant Facility Mgt Dept'],
    ],
  },
  {
    id: 'div-lcd',
    name: 'Logistic Control Div',
    departments: [
      ['dept-lcd-1', 'PPE & Warehouse Dept'],
      ['dept-lcd-2', 'Logistic Operation Dept'],
    ],
  },
  {
    id: 'div-pov',
    name: 'Plant Operation Vehicle Div',
    departments: [
      ['dept-pov-1', 'Plant Operation Vehicle Dept'],
      ['dept-pov-2', 'Direct MP & Detail Production Dept'],
    ],
  },
  {
    id: 'div-pcd',
    name: 'Production Control Div',
    departments: [
      ['sample-dept-2', 'Production Control Dept (contoh)'],
      ['dept-pcd-2', 'Administration Dept'],
    ],
  },
  {
    id: 'div-lpm',
    name: 'Logistics Planning & Mgt Div',
    departments: [
      ['dept-lpm-1', 'Human Resource Dept'],
      ['dept-lpm-2', 'Purchasing Dept'],
    ],
  },
];

const SECTION_NAMES: Record<string, [string, string]> = {
  'sample-dept-1': ['sample-section-1', 'sample-section-2'],
};
const LABELS: Record<string, string> = {
  'sample-section-1': 'Section contoh A',
  'sample-section-2': 'Section contoh B',
};

export function sampleOrganization(): TftOrgUnit[] {
  const units: TftOrgUnit[] = [];
  for (const division of DIVISIONS) {
    units.push({ id: division.id, name: division.name, level: 'Divisi', parentId: null });
    for (const [deptId, deptName] of division.departments) {
      units.push({ id: deptId, name: deptName, level: 'Department', parentId: division.id });
      const sections = SECTION_NAMES[deptId] ?? [`${deptId}-s1`, `${deptId}-s2`];
      sections.forEach((sectionId, s) => {
        const short = deptName.replace(/ \(contoh\)$/, '').replace(/ Dept$/, '');
        units.push({
          id: sectionId,
          name: LABELS[sectionId] ?? `${short} Section ${s + 1}`,
          level: 'Section',
          parentId: deptId,
        });
      });
    }
  }
  return units;
}
