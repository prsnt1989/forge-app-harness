import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { PERSONAS } from '@/lib/personas';
import {
  User,
  Shield,
  Users,
  Briefcase,
  Building2,
  HardHat,
  GraduationCap,
  HeartPulse,
  Receipt,
  Leaf,
  FileSearch,
  Crown,
  Settings,
  LogIn,
  type LucideIcon,
} from 'lucide-react';

/** Persona `icon` names map to lucide-react icons; extend as needed. */
const ICON_MAP: Record<string, LucideIcon> = {
  User,
  Shield,
  Users,
  Briefcase,
  Building2,
  HardHat,
  GraduationCap,
  HeartPulse,
  Receipt,
  Leaf,
  FileSearch,
  Crown,
  Settings,
};

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();

  function handleSelect(personaId: string) {
    login(personaId);
    navigate('/');
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4 py-12">
      {/* Header */}
      <div className="text-center mb-10">
        <div className="flex items-center justify-center gap-3 mb-4">
          <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
            <LogIn className="w-5 h-5 text-primary-foreground" />
          </div>
          <h1 className="text-3xl font-bold text-foreground tracking-tight">
            {{project_name}}
          </h1>
        </div>
        <p className="text-sm text-muted-foreground mt-2">
          Select your role to continue
        </p>
      </div>

      {/* Persona grid */}
      <div className="w-full max-w-6xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {PERSONAS.map((persona) => {
          const IconComponent = ICON_MAP[persona.icon] || User;

          return (
            <button
              key={persona.id}
              onClick={() => handleSelect(persona.id)}
              className="group bg-card text-card-foreground rounded-xl p-5 text-left border border-border ring-1 ring-foreground/5 hover:border-primary hover:ring-primary/30 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-accent flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                  <IconComponent className="w-5 h-5 text-accent-foreground group-hover:text-primary transition-colors" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-foreground text-sm truncate">
                    {persona.name}
                  </p>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {persona.role}
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-3 line-clamp-2">
                {persona.description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Footer */}
      <p className="text-xs text-muted-foreground mt-10">
        {{project_name}} — Demo Environment
      </p>
    </div>
  );
}
