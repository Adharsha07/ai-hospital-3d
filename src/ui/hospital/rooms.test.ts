import { expect, it } from 'vitest';
import { HEALTHCARE_SEGMENTS } from '../../architectures/healthcareSegments';
import { HELPERS } from './rooms';

it('there is one robot for every specialist, in the order of the segment', () => {
  expect(HELPERS.map(([id]) => id)).toEqual(HEALTHCARE_SEGMENTS.find((s) => s.id === 'work')!.nodes);
});
