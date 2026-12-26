import { afterEach, describe, expect, it } from "vitest";
import { cleanUp, enter, guest, signIn, staff } from "./helpers";

afterEach(cleanUp);

describe("диктовка", () => {
  it("не больше 60 записей в сутки на сотрудника, даже если слать разом", async () => {
    const { client } = await enter(await staff("agent"), "ноутбук");
    const other = (await enter(await staff("agent"), "телефон")).client;
    const results = await Promise.all(Array.from({ length: 63 }, () => client.rpc("start_dictation")));
    expect(results.filter((r) => !r.error)).toHaveLength(60);
    expect(new Set(results.flatMap((r) => (r.error ? [r.error.message] : [])))).toEqual(new Set(["too_many_dictations"]));
    expect((await other.rpc("start_dictation")).error).toBeNull();
  });

  it("гостю и неразрешённому устройству закрыто", async () => {
    expect((await guest().rpc("start_dictation")).error?.code).toBe("42501");
    const { client } = await signIn(await staff("agent"));
    expect((await client.rpc("start_dictation")).error?.code).toBe("42501");
  });
});
