/** Who a homepage is written for. Each has its own address; anything else shows the one for exams. */
export type Audience = 'exams' | 'schools' | 'pro';

export const AUDIENCE_PATH: Record<Audience, string> = { exams: '/exams', schools: '/schools', pro: '/pro' };

export function audienceOf(path: string): Audience {
  const name = path.replace(/^\/readloop/, '').replace(/\/+$/, '');
  return name === '/schools' ? 'schools' : name === '/pro' ? 'pro' : 'exams';
}
