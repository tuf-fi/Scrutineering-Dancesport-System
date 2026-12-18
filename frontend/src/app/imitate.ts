import { Role } from '@bis/shared'
import { ROLE_LABEL } from '../lib/format.ts'

// The staff roles the developer account can imitate
export const IMITABLE: Role[] = [Role.Admin, Role.Secretariat, Role.Scrutineer, Role.Chairperson, Role.Compere, Role.Barker]

// What the developer account's card says under its name
export const roleText = (dev: boolean | undefined, imitating: Role | null, role: Role) =>
  dev ? (imitating ? `Imitating ${ROLE_LABEL[role]}` : 'Dev') : ROLE_LABEL[role]
