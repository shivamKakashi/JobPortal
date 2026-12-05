/** The HiLabs-curated lists every area picks from: programmes and skills. */

export interface Program {
  programId: string;
  code: string;
  name: string;
  status?: 'ACTIVE' | 'COMPLETED';
}

export interface Skill {
  skillId: string;
  name: string;
}
