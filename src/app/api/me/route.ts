import { apiFailure, ok } from "@/lib/api";
import { authorizerAllowed, requireAnyRole } from "@/lib/auth";
import { permissionsByRole } from "@/lib/permissions";

export async function GET() {
  try {
    const { user, role, appUser } = await requireAnyRole();
    return ok({
      user: {
        id: user.id,
        email: user.email,
        full_name: appUser.full_name,
        pos_user_id: appUser.pos_user_id,
      },
      role,
      permissions: permissionsByRole[role],
      can_authorize_releases: await authorizerAllowed(role),
    });
  } catch (error) {
    return apiFailure(error);
  }
}
