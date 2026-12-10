const PLAYER_PROFILE_AVATARS = Object.freeze([
  Object.freeze({ id: "user", name: "スタンダード", classes: ["user"] }),
  Object.freeze({ id: "cpu", name: "ロボット", classes: ["cpu"] }),
  Object.freeze({ id: "smile", name: "スマイル", classes: ["user", "avatar-smile"] }),
  Object.freeze({ id: "glasses", name: "メガネ", classes: ["user", "avatar-glasses"] }),
  Object.freeze({ id: "cap", name: "キャップ", classes: ["user", "avatar-cap"] }),
  Object.freeze({ id: "hair", name: "ヘアスタイル", classes: ["user", "avatar-hair"] }),
  Object.freeze({ id: "robot_round", name: "ラウンドロボ", classes: ["cpu", "avatar-robot-round"] }),
  Object.freeze({ id: "robot_antenna", name: "アンテナロボ", classes: ["cpu", "avatar-robot-antenna"] })
]);

function playerProfileAvatarDefinition(avatarId) {
  return PLAYER_PROFILE_AVATARS.find((avatar) => avatar.id === avatarId) || PLAYER_PROFILE_AVATARS[0];
}

function applyPlayerProfileAvatar(element, profile) {
  if (!element) return;
  const removableClasses = PLAYER_PROFILE_AVATARS.flatMap((avatar) => avatar.classes);
  element.classList.remove(...new Set(removableClasses));
  let photo = element.querySelector(".profile-avatar-photo");
  if (profile.avatarPhoto) {
    if (!photo) {
      photo = document.createElement("img");
      photo.className = "profile-avatar-photo";
      photo.alt = "";
      photo.draggable = false;
      element.append(photo);
    }
    if (photo.getAttribute("src") !== profile.avatarPhoto) photo.src = profile.avatarPhoto;
  } else {
    photo?.remove();
    element.classList.add(...playerProfileAvatarDefinition(profile.avatarId).classes);
  }
}
