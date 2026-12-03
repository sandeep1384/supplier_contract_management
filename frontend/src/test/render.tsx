import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useRoutes } from "react-router";
import { tokenStore } from "@/api/client";
import { AppProviders } from "@/app/App";
import { createQueryClient } from "@/app/queryClient";
import { routes } from "@/app/routes";

/*
 * The app's route objects mounted in declarative mode. (The data router builds Fetch Requests
 * with jsdom's AbortSignal, which Node's fetch rejects; the routes themselves are identical.)
 */
function Routes() {
  return useRoutes(routes);
}

/**
 * Renders the real route tree at a URL, with real providers, against the MSW API.
 * Pass signedIn: false to start at the sign-in page.
 */
export function renderApp(path = "/", { signedIn = true }: { signedIn?: boolean } = {}) {
  if (signedIn) tokenStore.set("test-token");
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, staleTime: Infinity } });
  const user = userEvent.setup();
  const utils = render(
    <AppProviders queryClient={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes />
      </MemoryRouter>
    </AppProviders>,
  );
  return { ...utils, user, queryClient };
}
