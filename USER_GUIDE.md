# SX AI User Guide (ব্যবহার নির্দেশিকা)

## চালু ও বন্ধ করা (Start & stop)

- **চালু:** `E:\SX AI\run.bat`-এ double-click করুন। Browser-এ SX AI খুলে যাবে (http://127.0.0.1:3000)।
- **বন্ধ:** `stop.bat`-এ double-click করুন।
- Browser tab বন্ধ করলেও SX AI background-এ চলতে থাকে। আবার `run.bat` চাপলে শুধু browser খুলবে।

## Dashboard-এ কী কী আছে

| অংশ | কাজ |
|---|---|
| উপরের **Local AI / Cloud AI / PC Connected** | সবুজ মানে চালু। Local AI-এর জন্য Ollama চালু থাকতে হবে। Cloud AI ইচ্ছাকৃতভাবে বন্ধ |
| **AI Brain Core** | কোন অংশ তৈরি হয়ে গেছে (Ready) আর কোনটা কোন Phase-এ আসবে |
| **System Status** | Backend, database, agents ও PC control-এর আসল অবস্থা |
| **Agent cards** | ক্লিক করলে agent-টা কী করবে আর কবে আসবে, তা দেখাবে। এখনো কোনো agent "active" নয় |
| **Choose Your AI Character** | Character বেছে নিন, পছন্দটা save হয়ে থাকবে। এটা শুধু personality, আলাদা কোনো model নয় |
| **Command bar** | `settings` বা `tasks` লিখলে সেই page খুলবে। `add task ভিডিও এডিট` লিখলে আজকের task যোগ হবে। AI chat আসবে Phase 3-এ |
| **Voice Studio** | Windows-এর voice শুনে দেখুন, speed/pitch ঠিক করে **Apply Voice** চাপুন। **Test** চাপলে microphone পরীক্ষা হবে (কিছু record হয় না) |
| **Today's Tasks** | Task যোগ, সম্পন্ন, মুছে ফেলা, আর "…" menu থেকে কালকের দিনে সরানো |
| **Resource Monitor** | CPU, RAM, GPU আর Storage-এর লাইভ তথ্য |

## Keyboard shortcuts

- **Ctrl + K:** page, task আর command খোঁজা

## আপনার নাম ও weather

Settings → General-এ নাম বদলানো যায়। Weather default-এ বন্ধ থাকে। চালু করে শহরের নাম (যেমন Dhaka) দিলে
dashboard-এ তাপমাত্রা দেখাবে। এর জন্য internet লাগে, আর শুধু শহরের নামটাই পাঠানো হয়।

## Animation বন্ধ করা

Settings → Appearance → Animations বন্ধ করে দিন।

## আপনার data কোথায় থাকে

সবকিছু আপনার PC-তেই থাকে, `E:\SX AI\data` folder-এ। Backup রাখতে SX AI বন্ধ করে folder-টা copy করে রাখুন।
