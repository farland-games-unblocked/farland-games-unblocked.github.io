const sdkVersion = "2.0.0";
window.crazySdkInitOptions = {
  wrapper: {
    engine: "construct3",
    sdkVersion: sdkVersion,
  },
};

let initState = "uninitialized";
let initResolvers = [];

function ensureLoad() {
  if (initState === "initialized") {
    return Promise.resolve();
  }
  loadHtmlSdk();
  return new Promise((resolve) => {
    initResolvers.push(async () => {
      resolve();
    });
  });
}

const adModule = {
  async requestAd(type) {
    await ensureLoad();
    return new Promise((resolve, reject) => {
      const callbacks = {
        adFinished: () => {
          resolve();
        },
        adError: (errorMessage, errorData) => {
          reject("Failed to display " + type + " ad, error: ", errorMessage + ", errorData:" + errorData);
        },
        adStarted: () => {},
      };
      window.CrazyGames.SDK.ad.requestAd(type, callbacks);
    });
  },
  async hasAdblock() {
    await ensureLoad();
    return await window.CrazyGames.SDK.ad.hasAdblock();
  },
};

const gameModule = {
  async happytime() {
    await ensureLoad();
    window.CrazyGames.SDK.game.happytime();
  },
  async gameplayStart() {
    await ensureLoad();
    window.CrazyGames.SDK.game.gameplayStart();
  },
  async gameplayStop() {
    await ensureLoad();
    window.CrazyGames.SDK.game.gameplayStop();
  },
  async inviteLink(params) {
    await ensureLoad();
    return await window.CrazyGames.SDK.game.inviteLink(params);
  },
  getInviteParameter(paramName) {
    const queryString = window.location.search;
    const urlParams = new URLSearchParams(queryString);
    return urlParams.get(paramName);
  },
};

const bannerModule = {
  // the banner module is relying on overlay banners, similar to Unity SDK
  async requestBanners(banners) {
    await ensureLoad();

    if (!banners || !Array.isArray(banners)) {
      console.error("requestBanners function is taking an array of banners as parameter.");
      return;
    }

    const invalidBanners = banners.some(
      (banner) => !banner.id || !banner.width || !banner.height || banner.x === undefined || banner.y === undefined
    );

    if (invalidBanners) {
      console.error('Some properties are missing in your banner objects, a banner requires: "x", "y", "width", "height" and "id"');
      return;
    }

    const requestBanners = banners.map((banner) => ({
      id: banner.id,
      position: { x: banner.x, y: banner.y },
      anchor: { x: 0, y: 0 }, // banners will be positioned from the bottom left of the screen
      pivot: { x: 0, y: 0 }, // banner pivot is in the bottom left of the container
      size: banner.width + "x" + banner.height,
    }));

    window.CrazyGames.SDK.banner.requestOverlayBanners(requestBanners, function (bannerId, message, error) {
      if (message === "bannerError") {
        console.error("Failed to render " + bannerId + " error: ", error);
      }
    });
  },
  async hideAllBanners() {
    await ensureLoad();
    window.CrazyGames.SDK.banner.requestOverlayBanners([], function () {});
  },
};

window.CrazyGamesConstructSDK = {
  ad: adModule,
  game: gameModule,
  banner: bannerModule,
};

function loadHtmlSdk() {
  if (initState !== "uninitialized") {
    return;
  }
  initState = "requested";
  const tag = document.createElement("script");
  tag.src = "https://sdk.crazygames.com/crazygames-sdk-v2.js";
  tag.async = true;
  tag.onload = async () => {
    initState = "initialized";
    initResolvers.forEach((resolver) => resolver());
    initResolvers = [];
  };
  tag.onerror = () => error("Failed to load CrazySDK JS. Please check your internet connection.");
  document.head.appendChild(tag);
}

loadHtmlSdk();
