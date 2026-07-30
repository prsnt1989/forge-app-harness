/**
 * Persona registry for {{project_name}}.
 *
 * FILL-SLOT — refine this per app.
 * Replace the generic personas below with one entry per persona from the
 * interview. The auth context, nav, and route-gating (ProtectedRoute) all read
 * from here, and the `id` values must match the backend registry in
 * app/auth/domain.py.
 */

export interface PersonaConfig {
  id: string;
  name: string;
  role: string;
  icon: string; // lucide-react icon name (see ICON_MAP in Login.tsx)
  description: string;
  allowedPages: string[];
  allowedTools: string[];
  welcomeMessage: string;
}

/** Every route path in the app; personas draw their allowedPages from this. */
export const ALL_PAGES = ['/'];

/** Every agent tool/specialist name; personas draw allowedTools from this. */
export const ALL_TOOLS: string[] = [];

/** Generic starter personas so the app works before refinement. */
export const PERSONAS: PersonaConfig[] = [
  {
    id: 'admin',
    name: 'Administrator',
    role: 'Platform Admin',
    icon: 'Shield',
    description: 'Full access to every page and tool.',
    allowedPages: ['/'],
    allowedTools: [],
    welcomeMessage: 'Welcome, Admin. You have full access to the platform.',
  },
  {
    id: 'user',
    name: 'Standard User',
    role: 'User',
    icon: 'User',
    description: 'Everyday access to the core workspace.',
    allowedPages: ['/'],
    allowedTools: [],
    welcomeMessage: "Hello! Here's your workspace.",
  },
];

export function getPersonaById(id: string): PersonaConfig | undefined {
  return PERSONAS.find((p) => p.id === id);
}
