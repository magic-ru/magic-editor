[

// Тесточивмент dellete

   // Копилка
   {
      "levels" : [[0,0,""],
                 [1,10,"Начинающий",{"modifiers" : {"absolute" : {"vitality" : 1}},"req_level":"4"}],
                 [2,50,"Продвинутый",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"9"}],
                 [3,100,"Опытный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"14"}],
                 [4,500,"Заслуженный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"18"}],
                 [5,1000,"Почтенный",{"modifiers" : {"absolute" : {"vitality" : 3}},"req_level":"25"}]
                 ],
      "icon" : "pve_moneybox",
      "is_default" : 1,
      "name" : "Копилка",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Накапливайте золотые баблоны",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "once",
      "rank_id" : "money_box"
   },

  // Овнить много и часто
   {
      "levels" :
         [
         [0,0,""],
         [1,10000,"Начинающий", {"modifiers" : {"percent":{"resilence":1}},"req_level":"2"}],
         [2,25000,"Продвинутый",{"modifiers" : {"percent" : {"resilence" : 2}},"req_level":"8"}],
         [3,100000,"Опытный",{"modifiers" : {"percent" : {"resilence" : 2}},"req_level":"15"}],
         [4,250000,"Заслуженный",{"modifiers" : {"percent" : {"resilence" : 3}},"req_level":"20"}],
         [5,500000,"Почтенный",{"modifiers" : {"percent" : {"resilence" : 4}},"req_level":"25"}]
         ],
      "icon" : "pvp_honorbox",
      "is_default" : 1,
      "name" : "Овнить много и часто",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Накопите много-много овния ",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "once",
      "rank_id" : "honour_box"
   },

   // Долгие прогулки

   {
      "icon" : "pve_emblems",
      "start_level" : 0,
      "sortby" : 100,
      "chanel" : "have_item",
      "rank_id" : "emblems",
      "list" : [
         2138,
         2139,
         2140,
         1674,
         731,
         2508,
         3000,
         2978,
         2792
      ],
      "levels" : [
      [0,0,""],
         [1,10,"Начинающий", {"modifiers" : {"percent" : { "power": 1 }},"req_level":"4"}],
         [2,50,"Продвинутый",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"7"}],
         [3,100,"Опытный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"11"}],
         [4,500,"Заслуженный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"13"}],
         [5,1000,"Почтенный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"15"}]
         ],

      "is_default" : 1,
      "name" : "Долгие прогулки по подземельям",
      "description" : "Собирайте эмблемы и значки в боях с монстрами подземелий (или покупайте в Реальном Магазине)",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "default",
      "class" : "Rank::Achivement"
   },

   // Турниры - наше все!

   {
      "levels" : [
         [0,0,""],
         [1,1,"Начинающий", {"modifiers" : {"absolute" : { "absorb": 1 }},"req_level":"2"}],
         [2,5,"Продвинутый",{"modifiers" : {"absolute" : {"absorb" : 1}},"req_level":"8"}],
         [3,10,"Опытный",{"modifiers" : {"absolute" : {"absorb" : 1}},"req_level":"15"}],
         [4,25,"Заслуженный",{"modifiers" : {"absolute" : {"absorb" : 1}},"req_level":"20"}],
         [5,100,"Почтенный",{"modifiers" : {"absolute" : {"absorb" : 1}},"req_level":"25"}]
         ],
      "icon" : "pvp_win_tourney",
      "is_default" : 1,
      "name" : "Турниры - наше все!",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Побеждайте в турнирах, покажите кто в доме хозяин!",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "default",
      "rank_id" : "win_tourney"
   },

   // Кто тут самый главный!?

   {
      "levels" : [

         [0,0,""],
         [1,2,"Начинающий", {"modifiers" : {"percent" : { "critical": 1 }},"req_level":"2"}],
         [2,4,"Продвинутый",{"modifiers" : {"percent" : {"critical" : 2}},"req_level":"2"}],
         [3,6,"Опытный",{"modifiers" : {"percent" : {"critical" : 2}},"req_level":"2"}],
         [4,10,"Заслуженный",{"modifiers" : {"percent" : {"critical" : 3}},"req_level":"2"}],
         [5,20,"Почтенный",{"modifiers" : {"percent" : {"critical" : 4}},"req_level":"2"}]
         ],
      "icon" : "pvp_win_tourney_row",
      "is_default" : 1,
      "name" : "Кто тут самый главный!?",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Одерживайте победы во всех турнирах подряд",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "row",
      "rank_id" : "win_tourney_row"
   },

   // Первый - пошел! Второй - пошел!

   {
      "icon" : "win_tourney_battle",
      "levels" : [

         [0,0,""],
         [1,5,"Начинающий", {"modifiers" : {"percent" : { "armor": 1 }},"req_level":"2"}],
         [2,15,"Продвинутый",{"modifiers" : {"percent" : {"armor" : 1}},"req_level":"8"}],
         [3,25,"Опытный",{"modifiers" : {"percent" : {"armor" : 1}},"req_level":"15"}],
         [4,50,"Заслуженный",{"modifiers" : {"percent" : {"armor" : 1}},"req_level":"20"}],
         [5,100,"Почтенный",{"modifiers" : {"percent" : {"armor" : 2}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "sortby" : 100,
      "name" : "Первый - пошел! Второй - пошел!",
      "start_level" : 0,
      "description" : "Побеждайте соперников на турнирах",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "default",
      "class" : "Rank::Achivement",
      "rank_id" : "win_tourney_battle"
   },
   {   // Всех убью, один останусь!
      "levels" : [

         [0,0,""],
         [1,3,"Начинающий", {"modifiers" : {"percent" : { "dodge": 1 }},"req_level":"2"}],
         [2,7,"Продвинутый",{"modifiers" : {"percent" : {"dodge" : 1}},"req_level":"2"}],
         [3,13,"Опытный",{"modifiers" : {"percent" : {"dodge" : 2}},"req_level":"2"}],
         [4,20,"Заслуженный",{"modifiers" : {"percent" : {"dodge" : 2}},"req_level":"2"}],
         [5,35,"Почтенный",{"modifiers" : {"percent" : {"dodge" : 3}},"req_level":"2"}]
         ],
      "icon" : "win_tourney_battle_row",
      "is_default" : 1,
      "name" : "Всех убью, один останусь!",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Одерживайте победы в турнирных поединках, не потерпев ни одного поражения",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "row",
      "rank_id" : "win_tourney_battle_row"
   },

   // День славы

   {
      "icon" : "win_tourney_daily",
      "levels" : [

         [0,0,""],
         [1,1,"Начинающий", {"modifiers" : {"percent" : { "skill": 1 }},"req_level":"2"}],
         [2,2,"Продвинутый",{"modifiers" : {"percent" : {"skill" : 1}},"req_level":"2"}],
         [3,3,"Опытный",{"modifiers" : {"percent" : {"skill" : 2}},"req_level":"2"}],
         [4,4,"Заслуженный",{"modifiers" : {"percent" : {"skill" : 2}},"req_level":"2"}],
         [5,5,"Почтенный",{"modifiers" : {"percent" : {"skill" : 3}},"req_level":"2"}]
         ],
      "is_default" : 1,
      "name" : "День славы",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Побеждайте во всех доступных турнирах в течение одного дня",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "daily",
      "rank_id" : "win_tourney_daily"
   },

   // Ветеран арены

   {
      "levels" : [
         [0,0,""],
         [1,10,"Начинающий", {"modifiers" : {"percent" : { "resist": 1 }},"req_level":"2"}],
         [2,50,"Продвинутый",{"modifiers" : {"percent" : {"resist" : 1}},"req_level":"8"}],
         [3,100,"Опытный",{"modifiers" : {"percent" : {"resist" : 1}},"req_level":"15"}],
         [4,500,"Заслуженный",{"modifiers" : {"percent" : {"resist" : 1}},"req_level":"20"}],
         [5,1000,"Почтенный",{"modifiers" : {"percent" : {"resist" : 2}},"req_level":"25"}]
         ],
      "icon" : "win_arena",
      "is_default" : 1,
      "name" : "Ветеран арены",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Сражайтесь на обычных аренах и одерживайте победы",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "default",
      "rank_id" : "win_arena"
   },

   // Гнев гладиатора

   {
      "levels" : [
         [0,0,""],
         [1,3,"Начинающий", {"modifiers" : {"percent" : { "power": 1 }},"req_level":"2"}],
         [2,7,"Продвинутый",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"2"}],
         [3,12,"Опытный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"2"}],
         [4,16,"Заслуженный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"2"}],
         [5,20,"Почтенный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"2"}]
         ],
      "icon" : "win_arena_row",
      "is_default" : 1,
      "name" : "Гнев гладиатора",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Многократно победите соперников на арене, не потерпев ни одного поражения",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "row",
      "rank_id" : "win_arena_row"
   },
   {   // Живодер
      "icon" : "kill_monster",
      "levels" : [
         [0,0,""],
         [1,100,"Начинающий", {"modifiers" : {"percent" : { "power": 1}},"req_level":"1"}],
         [2,500,"Продвинутый",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"1"}],
         [3,2500,"Опытный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"1"}],
         [4,5000,"Заслуженный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"1"}],
         [5,20000,"Почтенный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"1"}]
         ],
      "is_default" : 1,
      "start_level" : 0,
      "name" : "Живодер",
      "sortby" : 100,
      "description" : "Просто убивайте монстров. Чем больше, тем лучше",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "grow",
      "rank_id" : "kill_monster"
   },
   {   // Последний герой
      "icon" : "last_hero_arena",
      "levels" : [
         [0,0,""],
         [1,5,"Начинающий", {"modifiers" : {"percent" : { "resist": 1 }},"req_level":"1"}],
         [2,10,"Продвинутый",{"modifiers" : {"percent" : {"resist" : 1}},"req_level":"4"}],
         [3,25,"Опытный",{"modifiers" : {"percent" : {"resist" : 1}},"req_level":"8"}],
         [4,50,"Заслуженный",{"modifiers" : {"percent" : {"resist" : 1}},"req_level":"12"}],
         [5,100,"Почтенный",{"modifiers" : {"percent" : {"resist" : 2}},"req_level":"16"}]
         ],
      "is_default" : 1,
      "name" : "Последний герой",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Одержите победу на арене, оставшись последним выжившим",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "default",
      "rank_id" : "last_hero_arena"
   },

   // Апгрейд комплит

   {
      "icon" : "pve_upgrade",
      "levels" : [
         [0,0,""],
         [1,10,"Начинающий", {"modifiers" : {"absolute" : { "vitality": 1 }},"req_level":"2"}],
         [2,25,"Продвинутый",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"8"}],
         [3,100,"Опытный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"15"}],
         [4,250,"Заслуженный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"20"}],
         [5,1000,"Почтенный",{"modifiers" : {"absolute" : {"vitality" : 3}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "name" : "Апгрейд комплит",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Не экономьте на своей экипировке - улучшайте ее  кристаллами.",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "default",
      "rank_id" : "use_crystal"
   },

   // Мусорщик

   {
      "icon" : "destroy_item",
      "levels" : [
         [0,0,""],
         [1,10,"Начинающий", {"modifiers" : {"absolute" : {"vitality": 1}},"req_level":"1"}],
         [2,25,"Продвинутый",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"1"}],
         [3,100,"Опытный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"15"}],
         [4,250,"Заслуженный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"20"}],
         [5,1000,"Почтенный",{"modifiers" : {"absolute" : {"vitality" : 3}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "name" : "Мусорщик",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Поддерживайте чистоту в инвентаре, выкидывая ненужные предметы.",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "default",
      "rank_id" : "destroy_item"
   },

   // Ветеран турниров

      {
      "icon" : "join_tourney",
      "sortby" : 100,
      "start_level" : 0,
      "chanel" : null,
      "param" : null,
      "list" : null,
      "levels" : [
         [0,0,""],
         [1,10,"Начинающий", {"modifiers" : {"percent" : { "power": 1 }},"req_level":"2"}],
         [2,20,"Продвинутый",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"8"}],
         [3,50,"Опытный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"15"}],
         [4,200,"Заслуженный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"20"}],
         [5,500,"Почтенный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "name" : "Ветеран турниров",
      "description" : "Примите участие во множестве турниров.",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "default",
      "rank_id" : "join_tourney"
      },

   // Старожил

   {
      "icon" : "days_online",
      "levels" : [

         [0,0,""],
         [1,10,"Начинающий", {"modifiers" : {"percent" : { "skill": 1 }},"req_level":"1"}],
         [2,30,"Продвинутый",{"modifiers" : {"percent" : {"skill" : 1}},"req_level":"1"}],
         [3,90,"Опытный",{"modifiers" : {"percent" : {"skill" : 2}},"req_level":"1"}],
         [4,180,"Заслуженный",{"modifiers" : {"percent" : {"skill" : 2}},"req_level":"1"}],
         [5,365,"Почтенный",{"modifiers" : {"percent" : {"skill" : 3}},"req_level":"1"}]
         ],
      "is_default" : 1,
      "name" : "Старожил",
      "sortby" : 100,
      "start_level" : 0,
      "description" : "Начисляется раз в день.",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "once_day",
      "rank_id" : "days_online"
   },

   // Постоялец

   {
      "icon" : "days_online_row",
      "levels" : [
         [0,0,""],
         [1,2,"Начинающий", {"modifiers" : {"percent" : { "critical": 1 }},"req_level":"1"}],
         [2,5,"Продвинутый",{"modifiers" : {"percent" : {"critical" : 1}},"req_level":"1"}],
         [3,14,"Опытный",{"modifiers" : {"percent" : {"critical" : 1}},"req_level":"1"}],
         [4,30,"Заслуженный",{"modifiers" : {"percent" : {"critical" : 1}},"req_level":"1"}],
         [5,100,"Почтенный",{"modifiers" : {"percent" : {"critical" : 1}},"req_level":"1"}]
         ],
      "is_default" : 1,
      "start_level" : 0,
      "name" : "Постоялец",
      "sortby" : 100,
      "description" : "Заходите в игру каждый день, без пропусков",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "class" : "Rank::Achivement",
      "type" : "once_day_row",
      "rank_id" : "days_online_row"
   },

   // Подарки дарены

   {
      "icon" : "gift_sent",
      "levels" : [
         [0,0,""],
         [1,5,"Начинающий", {"modifiers" : {"percent" : { "dodge": 1 }},"req_level":"5"}],
         [2,20,"Продвинутый",{"modifiers" : {"percent" : {"dodge" : 1}},"req_level":"10"}],
         [3,50,"Опытный",{"modifiers" : {"percent" : {"dodge" : 2}},"req_level":"15"}],
         [4,100,"Заслуженный",{"modifiers" : {"percent" : {"dodge" : 2}},"req_level":"20"}],
         [5,250,"Почтенный",{"modifiers" : {"percent" : {"dodge" : 3}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "sortby" : 100,
      "name" : "Широта души",
      "start_level" : 0,
      "description" : "Дарите подарки другим игрокам!",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "default",
      "class" : "Rank::Achivement",
      "rank_id" : "gift_sent"
   },

   // Подарки получены

   {
      "icon" : "gift_target",
      "levels" : [
         [0,0,""],
         [1,5,"Начинающий", {"modifiers" : {"percent" : { "block": 1 }},"req_level":"5"}],
         [2,20,"Продвинутый",{"modifiers" : {"percent" : {"block" : 1}},"req_level":"10"}],
         [3,40,"Опытный",{"modifiers" : {"percent" : {"block" : 2}},"req_level":"15"}],
         [4,80,"Заслуженный",{"modifiers" : {"percent" : {"block" : 2}},"req_level":"20"}],
         [5,200,"Почтенный",{"modifiers" : {"percent" : {"block" : 3}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "sortby" : 100,
      "name" : "Любимчик",
      "start_level" : 0,
      "description" : "Получите много-много подарков",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "default",
      "class" : "Rank::Achivement",
      "rank_id" : "gift_target"
    },
    {  // Больше медалей
      "icon" : "small_cup",
      "levels" : [
         [0,0,""],
         [1,50,"Начинающий", {"modifiers" : {"absolute" : { "vitality": 1 }},"req_level":"2"}],
         [2,100,"Продвинутый",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"8"}],
         [3,250,"Опытный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"15"}],
         [4,500,"Заслуженный",{"modifiers" : {"absolute" : {"vitality" : 2}},"req_level":"20"}],
         [5,1000,"Почтенный",{"modifiers" : {"absolute" : {"vitality" : 3}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "sortby" : 101,
      "name" : "Больше медалей!",
      "start_level" : 0,
      "description" : "Побеждайте на рейтинговых аренах",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "row",
      "class" : "Rank::Achivement",
      "rank_id" : "pvp_raiting1"
     },
     { // Главное - это не участие
      "icon" : "big_cup",
      "levels" : [
         [0,0,""],
         [1,2,"Начинающий", {"modifiers" : {"percent" : { "power": 1 }},"req_level":"2"}],
         [2,4,"Продвинутый",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"8"}],
         [3,13,"Опытный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"15"}],
         [4,26,"Заслуженный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"20"}],
         [5,52,"Почтенный",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"25"}]
         ],
      "is_default" : 1,
      "sortby" : 102,
      "name" : "Главное - это не участие",
      "start_level" : 0,
      "description" : "Выигрывайте не менее 10 рейтинговых арен в неделю",
      "tier" : "pvp",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "default",
      "class" : "Rank::Achivement",
      "rank_id" : "pvp_raiting2"
   },
   // { // Главное - это участие
      // "icon" : "mid_cup",
      // "levels" : [
         // [0,0,""],
         // [1,10,"Начинающий", {"modifiers" : {"absolute" : { "critical_power": 10 }},"req_level":"24"}],
         // [2,50,"Продвинутый",{"modifiers" : {"absolute" : {"critical_power" : 50}},"req_level":"24"}],
         // [3,100,"Опытный",{"modifiers" : {"absolute" : {"critical_power" : 100}},"req_level":"24"}],
         // [4,500,"Заслуженный",{"modifiers" : {"absolute" : {"critical_power" : 200}},"req_level":"24"}],
         // [5,1000,"Почтенный",{"modifiers" : {"absolute" : {"critical_power" : 400}},"req_level":"24"}]
         // ],
      // "is_default" : 1,
      // "sortby" : 103,
      // "name" : "Главное - это участие",
      // "start_level" : 0,
      // "description" : "Посещайте рейтинговые арены как можно чаще",
      // "tier" : "pvp",
      // "is_active" : 1,
      // "start_exp" : 0,
      // "type" : "default",
      // "class" : "Rank::Achivement",
      // "rank_id" : "pvp_raiting3"
   // },

   // Мартовик
   {
      "icon" : "8march_rep",
      "sortby" : 100,
      "start_level" : 0,
      "chanel" : null,
      "param" : null,
      "list" : null,
      "levels" : [
         [0,0,""],
         [1,8,"Настоящий Мартовик!",{"modifiers" : {"percent" : {"power" : 1}},"req_level":"1"}]
      ],
      "is_default" : 1,
      "name" : "Мартовик",
      "description" : "Вы прекрасно знаете, что нужно делать с женщинами (и не только 8-го марта).",
      "tier" : "pve",
      "is_active" : 1,
      "start_exp" : 0,
      "type" : "default",
      "class" : "Rank::Achivement",
      "rank_id" : "gift_march"
      }
]
