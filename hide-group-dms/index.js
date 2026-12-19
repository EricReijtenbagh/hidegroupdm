(function () {
  const { patcher, plugin, ui, metro } = vendetta;
  const { findByStoreName } = metro;
  const { React, ReactNative, FluxDispatcher } = metro.common;
  const { FormSection, FormRow, FormSwitch, FormText } = ui.components.Forms;
  const { ScrollView } = ReactNative;

  const store = plugin.storage;
  if (!store.hidden) store.hidden = {};
  if (store.autoUnhide === undefined) store.autoUnhide = false;

  const ChannelStore = findByStoreName("ChannelStore");
  const UserStore = findByStoreName("UserStore");
  const SortStore = findByStoreName("PrivateChannelSortStore");

  const unpatches = [];

  function idOf(c) {
    return typeof c === "string" ? c : c && c.id;
  }

  function refresh() {
    try {
      SortStore?.emitChange?.();
    } catch (e) {}
  }

  function setHidden(id, value) {
    if (value) store.hidden[id] = true;
    else delete store.hidden[id];
    refresh();
  }

  function filterList(list) {
    if (!Array.isArray(list)) return list;
    return list.filter((c) => !store.hidden[idOf(c)]);
  }

  function getGroupDMs() {
    let chans = [];
    if (typeof ChannelStore.getSortedPrivateChannels === "function") {
      chans = ChannelStore.getSortedPrivateChannels();
    } else if (typeof ChannelStore.getMutablePrivateChannels === "function") {
      chans = Object.values(ChannelStore.getMutablePrivateChannels());
    }
    return chans.filter((c) => c && c.type === 3);
  }

  function nameOf(c) {
    if (c.name) return c.name;
    const names = (c.recipients || []).map((id) => {
      const u = UserStore.getUser(id);
      return u ? u.globalName || u.username : "?";
    });
    return names.join(", ") || "Groepschat";
  }

  function onMessage(e) {
    try {
      if (!store.autoUnhide) return;
      const msg = e && e.message;
      if (!msg || !store.hidden[msg.channel_id]) return;
      const me = UserStore.getCurrentUser();
      if (msg.author && me && msg.author.id === me.id) return;
      delete store.hidden[msg.channel_id];
      refresh();
    } catch (err) {}
  }

  function Settings() {
    vendetta.storage.useProxy(store);
    const groups = getGroupDMs();
    return React.createElement(
      ScrollView,
      null,
      React.createElement(
        FormSection,
        { title: "Instellingen" },
        React.createElement(FormRow, {
          label: "Toon weer bij nieuw bericht",
          trailing: React.createElement(FormSwitch, {
            value: !!store.autoUnhide,
            onValueChange: (v) => {
              store.autoUnhide = v;
            },
          }),
        })
      ),
      React.createElement(
        FormSection,
        { title: "Groepschats (aan = verborgen)" },
        groups.length
          ? groups.map((c) =>
              React.createElement(FormRow, {
                key: c.id,
                label: nameOf(c),
                trailing: React.createElement(FormSwitch, {
                  value: !!store.hidden[c.id],
                  onValueChange: (v) => setHidden(c.id, v),
                }),
              })
            )
          : React.createElement(FormText, null, "Geen groepschats gevonden.")
      )
    );
  }

  return {
    onLoad() {
      if (SortStore) {
        ["getSortedChannels", "getPrivateChannelIds"].forEach((fn) => {
          if (typeof SortStore[fn] === "function") {
            unpatches.push(
              patcher.after(fn, SortStore, (args, res) => filterList(res))
            );
          }
        });
      }
      FluxDispatcher.subscribe("MESSAGE_CREATE", onMessage);
      refresh();
    },
    onUnload() {
      unpatches.forEach((u) => u());
      unpatches.length = 0;
      FluxDispatcher.unsubscribe("MESSAGE_CREATE", onMessage);
      refresh();
    },
    settings: Settings,
  };
})()
