export interface RomanticMessage {
  text: string;
  kind: "encouragement" | "praise" | "love";
}

export const romanticMessages: RomanticMessage[] = [
  { kind: "encouragement", text: "Semangat sayang! Kamu hebat, jangan lupa istirahat juga ya ❤️, istirahat itu penting." },
  { kind: "encouragement", text: "Pelan-pelan saja, tidak harus semuanya selesai hari ini, yang penting kelar kerjaan." },
  { kind: "encouragement", text: "Aku percaya kamu bisa melewati hari ini dengan baik, karena aku selalu mendoakanmu." },
  { kind: "encouragement", text: "Jangan terlalu keras sama diri sendiri ya, kamu sudah berusaha, kalo cape bilang." },
  { kind: "encouragement", text: "Satu langkah kecil hari ini tetap sebuah kemajuan, maju sikit lagi ke jala raya." },
  { kind: "encouragement", text: "Kalau capek, istirahat dulu. Kamu juga perlu dijaga, aku di sini." },
  { kind: "praise", text: "Kamu cantik, bukan cuma dari luar, tapi juga dari hati kamu. 💗" },
  { kind: "praise", text: "Hari ini ada satu orang yang bangga banget sama kamu." },
  { kind: "praise", text: "Kamu itu luar biasa, jangan pernah meragukan dirimu sendiri." },
  { kind: "praise", text: "Senyum kamu selalu jadi hal favoritku." },
  { kind: "praise", text: "Kamu lebih kuat dari yang kamu bayangkan." },
  { kind: "love", text: "Jangan lupa, ada aku yang selalu mendukung kamu." },
  { kind: "love", text: "Kalau dunia terasa berat, ingat kamu tidak sendirian." },
  { kind: "love", text: "Aku mungkin tidak selalu ada di sampingmu, tapi aku selalu mendoakanmu." },
  { kind: "love", text: "Terima kasih sudah menjadi bagian terindah dalam hidupku." },
  { kind: "love", text: "I love you, hari ini, besok, dan seterusnya. ❤️" },
];
