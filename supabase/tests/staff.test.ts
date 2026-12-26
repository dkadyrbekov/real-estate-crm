import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it } from "vitest";
import { authUser, cleanUp, enter, guest, hash, randomPhone, server, signIn, staff } from "./helpers";

afterEach(cleanUp);

const FORBIDDEN = "42501";

describe("лимит устройств", () => {
  it("одно место: второй браузер не входит, первый входит снова", async () => {
    const agent = await staff("agent");
    expect((await enter(agent, "ноутбук")).result).toBe("ok");
    expect((await enter(agent, "телефон")).result).toBe("denied");
    expect((await enter(agent, "ноутбук")).result).toBe("ok");
    const denials = await server().from("login_denials").select("label").eq("user_id", agent.id);
    expect(denials.data).toEqual([{ label: "телефон" }]);
  });

  it("выход место не освобождает", async () => {
    const agent = await staff("agent");
    const { client } = await enter(agent, "ноутбук");
    await client.auth.signOut();
    expect((await enter(agent, "телефон")).result).toBe("denied");
  });

  it("два места: третье устройство не входит", async () => {
    const agent = await staff("agent", { slots: 2 });
    const results = [];
    for (const device of ["ноутбук", "телефон", "планшет"]) results.push((await enter(agent, device)).result);
    expect(results).toEqual(["ok", "ok", "denied"]);
  });

  it("одновременные входы не занимают одно место вдвоём", async () => {
    const agent = await staff("agent");
    const results = await Promise.all(["а", "б", "в", "г"].map((d) => enter(agent, d).then((r) => r.result)));
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
  });

  it("на владельца лимит не действует", async () => {
    const owner = await staff("owner");
    expect((await enter(owner, "ноутбук")).result).toBe("ok");
    expect((await enter(owner, "телефон")).result).toBe("ok");
  });

  it("верный пароль в обход сайта данных не даёт", async () => {
    const agent = await staff("agent");
    await enter(agent, "ноутбук");
    const { client } = await signIn(agent);
    expect((await client.from("profiles").select("id")).data).toEqual([]);
    expect((await client.from("devices").select("id")).data).toEqual([]);
    expect((await client.rpc("my_access")).data).toEqual([]);
  });

  it("сессия отказанного устройства закрыта и в Auth", async () => {
    const agent = await staff("agent");
    await enter(agent, "ноутбук");
    const { client } = await enter(agent, "телефон");
    expect((await client.auth.updateUser({ password: "novyi-parol-1" })).error).not.toBeNull();
  });

  it("чужую сессию к своему устройству не привязать", async () => {
    const a = await staff("agent");
    const b = await staff("agent");
    const { session } = await signIn(b);
    const { data } = await server().rpc("register_device", {
      p_user: a.id, p_session: session, p_token_hash: hash("x"), p_label: "x",
    });
    expect(data).toBe("closed");
  });

  it("удалённое устройство сразу теряет доступ и освобождает место", async () => {
    const admin = await staff("admin");
    const agent = await staff("agent");
    const boss = (await enter(admin, "админ")).client;
    const old = (await enter(agent, "ноутбук")).client;
    const { data } = await boss.from("devices").select("id").eq("user_id", agent.id).single();
    expect((await boss.rpc("remove_device", { p_device: data!.id })).error).toBeNull();
    expect((await old.from("profiles").select("id")).data).toEqual([]);
    expect((await old.auth.updateUser({ password: "novyi-parol-1" })).error).not.toBeNull();
    expect((await enter(agent, "телефон")).result).toBe("ok");
  });

  it("мест не меньше, чем занято", async () => {
    const boss = (await enter(await staff("admin"), "админ")).client;
    const agent = await staff("agent", { slots: 2 });
    await enter(agent, "ноутбук");
    await enter(agent, "телефон");
    expect((await boss.rpc("set_device_slots", { p_user: agent.id, p_slots: 1 })).error?.message).toBe("slots_in_use");
    expect((await boss.rpc("set_device_slots", { p_user: agent.id, p_slots: 3 })).error).toBeNull();
    expect((await enter(agent, "планшет")).result).toBe("ok");
  });
});

describe("временный пароль", () => {
  it("до замены видно только своё имя, после замены открываются данные", async () => {
    const agent = await staff("agent", { temporary: true });
    const { client } = await enter(agent, "ноутбук");
    expect((await client.from("profiles").select("id")).data).toEqual([]);
    expect((await client.rpc("my_access")).data).toMatchObject([{ id: agent.id, must_change_password: true }]);
    expect((await client.rpc("password_changed", { p_user: agent.id })).error?.code).toBe(FORBIDDEN);
    await server().rpc("password_changed", { p_user: agent.id });
    expect((await client.from("profiles").select("id").eq("id", agent.id)).data).toHaveLength(1);
  });

  it("закрытая в Auth сессия не читает данные старым токеном", async () => {
    const agent = await staff("agent");
    const { client } = await enter(agent, "ноутбук");
    const { data } = await client.auth.getSession();
    const stolen = createClient(process.env.TEST_SUPABASE_URL!, process.env.TEST_SUPABASE_PUBLISHABLE_KEY!, {
      accessToken: async () => data.session!.access_token,
    });
    expect((await stolen.from("profiles").select("id").eq("id", agent.id)).data).toHaveLength(1);
    await client.auth.signOut();
    expect((await stolen.from("profiles").select("id")).data).toEqual([]);
  });

  it("сброс закрывает все входы, устройство остаётся за сотрудником", async () => {
    const boss = (await enter(await staff("admin"), "админ")).client;
    const agent = await staff("agent");
    const { client } = await enter(agent, "ноутбук");
    expect((await boss.rpc("start_password_reset", { p_user: agent.id })).error).toBeNull();
    expect((await client.rpc("my_access")).data).toEqual([]);
    expect((await enter(agent, "ноутбук")).result).toBe("ok");
    expect((await enter(agent, "телефон")).result).toBe("denied");
  });
});

describe("роли", () => {
  it("гость не читает ничего и не вызывает функции", async () => {
    for (const table of ["profiles", "staff_access", "devices", "login_denials"]) {
      expect((await guest().from(table).select("*")).error?.code, table).toBe(FORBIDDEN);
    }
    expect((await guest().rpc("my_access")).error?.code).toBe(FORBIDDEN);
    expect((await guest().rpc("owner_setup_open", { p_token_hash: hash("x") })).error?.code).toBe(FORBIDDEN);
  });

  it("агент видит коллег, но не их устройства и доступ, и ничего не меняет", async () => {
    const other = await staff("agent");
    await enter(other, "чужой");
    const me = await staff("agent");
    const { client, session } = await enter(me, "мой");
    expect((await client.from("profiles").select("phone").eq("id", other.id)).data).toEqual([{ phone: other.phone }]);
    expect((await client.from("staff_access").select("user_id")).data).toEqual([]);
    expect((await client.from("login_denials").select("id")).data).toEqual([]);
    expect((await client.from("devices").select("label")).data).toEqual([{ label: "мой" }]);
    expect((await client.from("devices").select("token_hash")).error?.code).toBe(FORBIDDEN);

    expect((await client.from("profiles").update({ role: "admin" }).eq("id", me.id)).error?.code).toBe(FORBIDDEN);
    expect((await client.from("staff_access").update({ device_slots: 5 }).eq("user_id", me.id)).error?.code).toBe(FORBIDDEN);
    const { data: device } = await client.from("devices").select("id").single();
    const calls: [string, Record<string, unknown>][] = [
      ["set_device_slots", { p_user: me.id, p_slots: 5 }],
      ["set_staff_role", { p_user: me.id, p_role: "admin" }],
      ["transfer_ownership", { p_user: me.id }],
      ["update_staff", { p_user: me.id, p_name: "Другое имя", p_phone: me.phone }],
      ["remove_device", { p_device: device!.id }],
      ["start_password_reset", { p_user: other.id }],
      ["add_staff", { p_user: me.id, p_name: "Имя", p_phone: randomPhone(), p_role: "agent", p_slots: 1 }],
      ["register_device", { p_user: me.id, p_session: session, p_token_hash: hash("z"), p_label: "z" }],
      ["login_attempt", { p_ip_hash: "x" }],
      ["create_owner", { p_token_hash: hash("x"), p_user: me.id, p_name: "Имя", p_phone: randomPhone() }],
    ];
    for (const [name, args] of calls) expect((await client.rpc(name, args)).error?.code, name).toBe(FORBIDDEN);
  });

  it("администратор заводит агентов, но не администраторов, и не трогает других администраторов", async () => {
    const me = await staff("admin");
    const { client } = await enter(me, "админ");
    const add = async (role: string) => {
      const p = await authUser();
      return client.rpc("add_staff", { p_user: p.id, p_name: "Новый", p_phone: p.phone, p_role: role, p_slots: 1 });
    };
    expect((await add("agent")).error).toBeNull();
    expect((await add("admin")).error?.code).toBe(FORBIDDEN);
    expect((await add("owner")).error?.message).toBe("bad_role");

    const agent = await staff("agent");
    const phone = randomPhone();
    expect((await client.rpc("update_staff", { p_user: agent.id, p_name: " Алия ", p_phone: phone })).error).toBeNull();
    expect((await client.from("profiles").select("full_name, phone").eq("id", agent.id)).data).toEqual([{ full_name: "Алия", phone }]);
    expect((await client.rpc("update_staff", { p_user: agent.id, p_name: "Алия", p_phone: me.phone })).error?.code).toBe("23505");

    const owner = await staff("owner");
    for (const target of [owner.id, me.id, (await staff("admin")).id]) {
      expect((await client.rpc("set_device_slots", { p_user: target, p_slots: 5 })).error?.code).toBe(FORBIDDEN);
      expect((await client.rpc("update_staff", { p_user: target, p_name: "Имя", p_phone: randomPhone() })).error?.code).toBe(FORBIDDEN);
      expect((await client.rpc("start_password_reset", { p_user: target })).error?.code).toBe(FORBIDDEN);
      expect((await client.rpc("set_staff_role", { p_user: target, p_role: "agent" })).error?.code).toBe(FORBIDDEN);
    }
  });

  it("владелец назначает и снимает администратора, себя снять не может", async () => {
    const owner = await staff("owner");
    const { client } = await enter(owner, "владелец");
    const agent = await staff("agent");
    const role = async () => (await server().from("profiles").select("role").eq("id", agent.id).single()).data?.role;
    expect((await client.rpc("set_staff_role", { p_user: agent.id, p_role: "admin" })).error).toBeNull();
    expect(await role()).toBe("admin");
    await client.rpc("set_staff_role", { p_user: agent.id, p_role: "agent" });
    expect(await role()).toBe("agent");
    expect((await client.rpc("set_staff_role", { p_user: owner.id, p_role: "agent" })).error?.code).toBe(FORBIDDEN);
  });

  it("передача роли владельца: меняются местами, новый владелец может снять прежнего", async () => {
    const owner = await staff("owner");
    const admin = await staff("admin");
    const agent = await staff("agent");
    const old = (await enter(owner, "владелец")).client;
    await enter(owner, "второе устройство");
    expect((await old.rpc("transfer_ownership", { p_user: agent.id })).error?.message).toBe("not_ready");
    expect((await old.rpc("transfer_ownership", { p_user: admin.id })).error).toBeNull();
    const roles = await server().from("profiles").select("id, role").in("id", [owner.id, admin.id]);
    expect(Object.fromEntries(roles.data!.map((r) => [r.id, r.role]))).toEqual({ [owner.id]: "admin", [admin.id]: "owner" });
    expect((await enter(owner, "третье")).result).toBe("denied");
    expect((await old.rpc("transfer_ownership", { p_user: admin.id })).error?.code).toBe(FORBIDDEN);
    const boss = (await enter(admin, "новый владелец")).client;
    expect((await boss.rpc("set_staff_role", { p_user: owner.id, p_role: "agent" })).error).toBeNull();
  });

  it("уволенный не входит и теряет доступ", async () => {
    const agent = await staff("agent");
    const { client } = await enter(agent, "ноутбук");
    await server().from("profiles").update({ status: "dismissed" }).eq("id", agent.id);
    expect((await client.rpc("my_access")).data).toEqual([]);
    expect((await enter(agent, "ноутбук")).result).toBe("closed");
  });
});

describe("первый владелец", () => {
  it("ссылка срабатывает один раз", async () => {
    const db = server();
    const token = hash("local-owner-setup");
    expect((await db.rpc("owner_setup_open", { p_token_hash: hash("чужая") })).data).toBe(false);
    expect((await db.rpc("owner_setup_open", { p_token_hash: token })).data).toBe(true);
    const existing = await staff("owner");
    expect((await db.rpc("owner_setup_open", { p_token_hash: token })).data).toBe(false);
    const p = await authUser();
    const args = { p_token_hash: token, p_user: p.id, p_name: "Владелец", p_phone: p.phone };
    // Второго владельца не даёт уникальный индекс, и ссылка при этом не сгорает.
    expect((await db.rpc("create_owner", args)).error?.code).toBe("23505");
    await db.auth.admin.deleteUser(existing.id);
    expect((await db.rpc("owner_setup_open", { p_token_hash: token })).data).toBe(true);
    expect((await db.rpc("create_owner", { ...args, p_token_hash: hash("чужая") })).error?.message).toBe("setup_closed");
  });
});

describe("подбор пароля", () => {
  it("после двадцати ошибок адрес ждёт, другой адрес нет, верный пароль не считается", async () => {
    const db = server();
    const ip = hash(randomPhone());
    const attempt = async (address = ip) => (await db.rpc("login_attempt", { p_ip_hash: address })).data as number | null;
    const all = await Promise.all(Array.from({ length: 30 }, () => attempt()));
    expect(all.filter((id) => id !== null)).toHaveLength(20);
    expect(await attempt(hash(randomPhone()))).not.toBeNull();
    await db.rpc("login_succeeded", { p_attempt: all.find((id) => id !== null)! });
    expect(await attempt()).not.toBeNull();
    expect(await attempt()).toBeNull();
  });
});
