import { createServerFn } from "@tanstack/react-start";
import { requireProjectContext } from "./middleware";
import { GoogleMapsService } from "@/server/features/local-seo/services/GoogleMapsService";
import { signMapTileToken } from "@/server/features/local-seo/services/mapTileToken"; // playbook-seam
import { localProjectSchema } from "@/types/schemas/local-seo";
import { googleMapsViewportSchema } from "@/types/schemas/google-maps";

export const getLocalMapCopyright = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(localProjectSchema.extend({ viewport: googleMapsViewportSchema }))
  .handler(async ({ data, context }) => {
    // playbook-seam: return short-lived project-bound tile token alongside copyright
    const [copyright, tileToken] = await Promise.all([
      GoogleMapsService.getCopyright(data.viewport),
      signMapTileToken(context.projectId),
    ]);
    return { copyright, tileToken };
  });
