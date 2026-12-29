import { z } from 'zod';

/** What an admin may do in a section of MADP. */
export const AccessAction = z.enum(['view', 'create', 'edit', 'delete', 'manage', 'export']);
export type AccessAction = z.infer<typeof AccessAction>;

/** Rights on one panel, as the console needs them. `full`: the admin's role is not limited by section there. */
export const SectionAccessShape = z.object({
  full: z.boolean(),
  /** Section key to the actions held there. A section that is missing is hidden. */
  sections: z.record(z.string(), z.array(AccessAction)),
  locked: z.array(z.string()),
});
export type SectionAccess = z.infer<typeof SectionAccessShape>;
