import { SectionHeader } from "@/client/components/PageHeader";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { revalidateLogic } from "@tanstack/react-form";
import { toast } from "sonner";
import { z } from "zod";
import { useAppForm } from "@/client/components/form/useAppForm";
import { organizationContextQueryOptions } from "@/client/features/team/organizationQueries";
import { authClient } from "@/lib/auth-client";
import { hasOrgPermission } from "@/lib/org-permissions";

const nameSchema = z.object({
  name: z.string().trim().min(1, "Enter an organization name.").max(120),
});

/** The active organization's name, for owners and admins to change. */
export function OrganizationNameSection() {
  const { data } = useQuery(organizationContextQueryOptions());
  if (!data || !hasOrgPermission(data.role, { organization: ["update"] })) {
    return null;
  }
  return (
    // key resets the form when switching organizations
    <NameForm
      key={data.organizationId}
      organizationId={data.organizationId}
      name={data.organizationName}
    />
  );
}

function NameForm({
  organizationId,
  name,
}: {
  organizationId: string;
  name: string;
}) {
  const queryClient = useQueryClient();

  const renameMutation = useMutation({
    mutationFn: async (newName: string) => {
      const result = await authClient.organization.update({
        organizationId,
        data: { name: newName },
      });
      if (result.error) {
        throw new Error(
          result.error.message || "Failed to rename the organization",
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: organizationContextQueryOptions().queryKey,
      });
      toast.success("Organization renamed");
    },
  });

  const form = useAppForm({
    defaultValues: { name },
    validationLogic: revalidateLogic(),
    validators: { onDynamic: nameSchema },
    onSubmit: async ({ value, formApi }) => {
      const trimmed = value.name.trim();
      await renameMutation.mutateAsync(trimmed);
      // The saved name is the new baseline, so Save disables again. An edit
      // made while the save ran replaces the values object and is kept.
      if (formApi.state.values === value) formApi.reset({ name: trimmed });
    },
  });

  return (
    <section className="space-y-3">
      <SectionHeader title="Organization" />
      <form.AppForm>
        <form.Form className="flex flex-wrap items-end gap-3">
          <div className="max-w-md min-w-48 flex-1">
            <form.AppField name="name">
              {(field) => (
                <field.TextField label="Name" required maxLength={120} />
              )}
            </form.AppField>
          </div>
          <form.Subscribe selector={(state) => state.isDefaultValue}>
            {(unchanged) => (
              <form.SubmitButton disabled={unchanged}>
                Save changes
              </form.SubmitButton>
            )}
          </form.Subscribe>
        </form.Form>
      </form.AppForm>
    </section>
  );
}
