"use client";

import { useActionState } from "react";
import { Button, Input } from "@/components/ui";
import { deleteMyAccount, type DeleteAccountState } from "./actions";

/** Typing the username is the confirmation. The server action checks it again. */
export function DeleteAccountForm({ username }: { username: string }) {
  const [state, formAction, pending] = useActionState<DeleteAccountState, FormData>(
    deleteMyAccount,
    {},
  );
  return (
    <section
      aria-labelledby="delete-account"
      className="flex flex-col gap-3 border-t border-border pt-6"
    >
      <h2 id="delete-account" className="m-0 text-xl">
        Delete account
      </h2>
      <p className="m-0 text-[15px] text-muted">
        This removes your email, name, picture, bio, links, follows, bookmarks and progress, and
        signs you out everywhere. Drafts and articles waiting for review are withdrawn. Published
        articles and comments stay up, shown as &ldquo;Deleted user&rdquo;, under their CC BY-SA
        licence. @{username} can&apos;t be used again. This can&apos;t be undone.
      </p>
      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <Input
          label={`Type ${username} to confirm`}
          name="confirm"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          error={state.error}
        />
        <div>
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? "Deleting…" : "Delete my account"}
          </Button>
        </div>
      </form>
    </section>
  );
}
