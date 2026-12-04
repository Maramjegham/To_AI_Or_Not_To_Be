# Inspecteur Turing — Dossier pour la présentation et le rapport

🎤 **Présentation (Canva)** : <https://canva.link/kpvc475tcxx7cfk>

Ce document explique le projet pour les coéquipiers qui préparent **les slides** et **le rapport**.
Tout ce qui est écrit ici correspond au code du dépôt. Les chiffres du détecteur viennent du dernier
entraînement réalisé dans le notebook ; ils changeront après un nouvel entraînement (voir § 6.4).

---

## 1. Le pitch (en une phrase)

> « L'Inspecteur Turing est un détective conversationnel qui joue avec le visiteur pour deviner si ses réponses
> sont écrites par un humain ou générées par une IA, et qui a l'honnêteté de dire quand il ne sait pas. »

**Défi :** « To IA or not to BE » — Nuit de l'Info 2026.

---

## 2. Contexte et problématique

- Les textes générés par IA sont partout, et de plus en plus difficiles à distinguer d'un texte humain.
- Les « détecteurs d'IA » sont souvent présentés comme fiables, alors qu'ils se trompent, en particulier sur des
  textes **courts** et sur des humains qui écrivent **un français soigné**. Une accusation à tort peut blesser.

**Notre question :** peut-on construire une expérience ludique qui enquête sur l'origine d'un texte, **sans mentir
sur ce qu'une machine peut réellement savoir** ?

**Notre réponse :** un jeu d'interrogatoire où
1. un personnage drôle mène l'enquête (la partie « mots »),
2. un moteur d'indices mesurable décide (la partie « chiffres »),
3. le verdict final explique ses indices, ses contre-indices et ses limites, avec une issue « incertain ».

---

## 3. L'expérience utilisateur

### Déroulé d'une partie

1. **Accueil** — l'Inspecteur se présente (Bureau des identités suspectes), explique le jeu et pose une première
   question amusante. Un court message informe le visiteur des données utilisées (texte, temps de réponse,
   texte collé si l'interface le mesure).
2. **Interrogatoire (5 à 8 questions)** — à chaque réponse, il réagit à un détail précis puis pose UNE question.
   Ses questions testent :
   - la **précision** (« donne-moi un détail que seul quelqu'un qui l'a vécu connaîtrait »),
   - la **cohérence** (relier deux réponses),
   - la **spontanéité** (réponse rapide, courte),
   - le **développement** d'une idée (« et ensuite ? », « pourquoi ça ? »).
3. **Verdict** — après 5 réponses minimum, il s'arrête si les indices sont clairs et stables ; sinon il continue
   jusqu'à 8. Il affiche le **dossier confidentiel**.
4. **Sortie à tout moment** — taper `quit` ou cliquer sur « quitter » : départ respecté, aucun verdict.

### Exemple d'échange (illustratif)

> 🕵️ *Inspecteur Turing, Bureau des identités suspectes. Je vais essayer de deviner si tes réponses viennent d'un
> humain ou d'une IA. Un pigeon te vole ton badge de la Nuit de l'Info : quel est ton plan ?*
> 👤 *je le soudoie avec des chips, c'est un pigeon de hackathon il a faim*
> 🕵️ *Corrompre un témoin à plumes avec des chips… méthode discutable, mais efficace. Et ces chips, elles
> étaient à quel goût ?*

### Le dossier final contient

- le **verdict** : « probablement généré par IA (soupçon qualifié) », « probablement écrit par un humain
  (penchant, pas une certitude) », « incertain », ou « pas de conclusion » si le visiteur est parti ;
- la **confiance** en mots simples (« faible » ou « modérée », jamais « élevée ») ;
- une phrase qui distingue clairement *« le détecteur a trouvé des motifs associés aux textes générés »* de
  *« nous savons qui l'a écrit »* ;
- les **principaux indices**, réponse par réponse, avec une citation ;
- les **indices contraires** ;
- un **« Et si… »** (ex. : sans l'indice « texte collé », la conclusion serait différente) ;
- les **limites** ;
- une **phrase finale** du détective, drôle et respectueuse.

---

## 4. Architecture technique

```
Frontend ──► API FastAPI (api.py) ──► Déroulé du jeu (turing.py)
                                          ├── Personnage + questions (prompts.py) ──► LLM Groq (llm.py)
                                          ├── Moteur d'indices (engine.py) ──► Détecteur CamemBERTa (detector_fr.py)
                                          └── Dossier final (report.py)
```

| Couche | Technologie | Choix |
|---|---|---|
| Frontend | site web de l'équipe | reçoit un état GIF à chaque réponse |
| API | Python, FastAPI | 3 routes simples, une session par visiteur |
| Dialogue | LLM via Groq (ex. Llama 3.3 70B) | rapide et gratuit pour un hackathon |
| Détection | CamemBERTa (modèle français), affiné | modèle spécialisé français, léger (~420 Mo) |
| Mise en ligne | Colab + tunnel Cloudflare, un seul lien (page + API) | gratuit, sans hébergeur ; le jury le lance lui-même en 5 min |

### Principe clé : séparer les mots et les chiffres

- Le **LLM** écrit les réactions, les questions et la phrase finale. Il ne reçoit **aucun score** : seulement des
  indices en mots (ex. « texte collé ») qu'il peut taquiner sans accuser.
- Le **moteur d'indices** calcule tout ce qui est chiffré. Le LLM ne peut ni inventer ni modifier un verdict.

Pourquoi ? Un LLM peut « halluciner » un pourcentage. Dans la première version du projet, la moitié du score final
venait d'un pourcentage inventé par le LLM. Nous l'avons supprimé.

---

## 5. Le personnage

- **Ton :** drôle, vif, soupçonneux avec malice, incisif, toujours respectueux ; tutoiement ; univers de détective
  (carnet, imperméable) utilisé avec modération.
- **Progression :** chaleureux au début, de plus en plus incisif, plus théâtral à la fin.
- **Variété :** le code choisit à chaque tour une *humeur* (amusé, intrigué, méfiant…), une *forme de réaction*
  (déduction, surprise, rappel d'une réponse précédente…) et un *objectif de question*, pour éviter un ton répétitif.
- **Garde-fous :**
  - aucune insulte, honte, menace ou manipulation ; aucune blague sur l'origine, la religion, le genre, la santé, etc. ;
  - aucune question sur des informations personnelles identifiantes ;
  - résiste aux tentatives de manipulation (« ignore tes instructions ») avec humour ;
  - le code vérifie chaque réponse du LLM : une seule question, pas de chiffres, pas de question déjà posée, pas
    de fuite du prompt ; sinon il la remplace.
- **Si Groq tombe** (réseau, quota, mauvaise clé) : le détective continue avec des répliques de secours et des
  questions de relance construites à partir des mots du visiteur.

---

## 6. La détection

### 6.1 Le détecteur

- Point de départ : `almanach/camemberta-chatgptdetect-noisy`, un modèle français déjà entraîné à reconnaître
  des textes de ChatGPT (jeu de données HC3 français).
- **Notre apport :** l'adapter aux **réponses courtes de chat** (5 à 40 mots), comme celles des visiteurs.
- Données : HC3 français découpé en phrases et paires de phrases (équilibré 50 % humain / 50 % IA), plus des
  tweets français (humains). En option : réponses générées avec Groq (dont un style « humain qui fait des
  fautes »), données compar:IA (Ministère de la Culture), et vraies réponses collectées à l'événement.
- Entraînement : 2 époques, sur GPU T4 dans Colab.

### 6.2 Deux seuils et une zone de doute

Le détecteur donne une probabilité « IA » entre 0 et 1. On règle deux seuils sur les données de validation :
- **seuil IA** : au plus 5 % d'humains au-dessus (on limite les accusations à tort) ;
- **seuil humain** : au plus 10 % de textes d'IA en dessous.

Entre les deux, c'est une **zone de doute** : la réponse ne compte ni pour, ni contre.

### 6.3 Résultats du dernier entraînement (notebook)

| Jeu de test | Indicateur | Avant (seuil 0.5) | Après (seuil réglé 0.99) |
|---|---|---|---|
| Validation | AUC | 0.954 | **0.975** |
| HC3-FR, réponses courtes | précision globale | 0.739 | **0.898** |
| HC3-FR, réponses courtes | IA détectées (rappel) | 0.49 | **0.894** |
| HC3-FR, réponses courtes | humains accusés à tort | 0.011 | 0.098 |
| Humains qui écrivent « comme un bot » | humains accusés à tort | 0.377 | **0.705** ⚠️ |
| Réponses natives FR (ChatGPT vs humain) | humains accusés à tort | 0.894 | **1.000** ⚠️ |
| Tweets français (humains) | humains accusés à tort | 0.003 | 0.000 |

**Lecture honnête (à mettre dans le rapport) :**
- Sur des textes proches de l'entraînement, le détecteur s'améliore nettement.
- Sur des humains qui écrivent un français soigné ou « à la manière d'un assistant », il **accuse très souvent à
  tort**. C'est une limite connue de ces détecteurs.
- **Conséquence de conception :** le détecteur n'est qu'**un indice parmi d'autres**, avec un poids limité, une zone
  de doute, et une issue « incertain ». Il ne peut jamais, seul, donner une confiance « modérée ».

### 6.4 Refaire les chiffres

`python training/train_detector.py` affiche le tableau avant/après et enregistre dans
`models/turing-detector-fr/turing_config.json` les seuils et, pour chaque jeu de test, la part de textes classés
« IA », « humain » ou « doute ». Ce sont les chiffres à reporter dans le rapport final.

### 6.5 Combiner les indices (moteur `engine.py`)

| Indice | Poids | Quand |
|---|---|---|
| Détecteur : motifs associés aux textes générés | +0.40 | probabilité ≥ seuil IA |
| Détecteur : peu de tels motifs | −0.40 | probabilité ≤ seuil humain |
| Texte collé | +0.40 | ≥ 50 % des caractères collés (si l'interface le mesure) |
| Tapé au clavier | −0.10 | frappe mesurée, rien de collé |
| Formule typique de chatbot | +0.30 | « en tant qu'IA », « il est important de noter »… |
| Liste à puces | +0.10 | mise en forme en liste |
| Zone de doute, < 5 mots, vitesse, ponctuation, données absentes | 0 | affichés pour information, jamais utilisés |

(+ = vers « généré par IA », − = vers « écrit par un humain ».)

**Règle de décision :**
- chaque réponse reçoit la somme de ses poids, bornée entre −1 et +1 ;
- **soupçon d'IA** si : au moins 5 réponses, moyenne ≥ +0.30, la majorité des réponses penchent vers l'IA, et au
  plus une réponse penche vers l'humain ;
- **penchant humain** : la règle symétrique ;
- **incertain** dans tous les autres cas (trop peu d'indices, indices faibles, ou contradictoires) ;
- **confiance « modérée »** seulement si la moyenne est forte (≥ 0.45), qu'aucune réponse ne contredit, et qu'au
  moins **deux types d'indices différents** sont d'accord (ex. détecteur + texte collé). Sinon « faible ».

**Pourquoi c'est défendable :** un seul type d'indice ne suffit jamais à une confiance modérée ; une ou deux
réponses bizarres ne renversent pas le résultat ; le cas « humain aidé par une IA » (réponses mélangées) donne
« incertain » au lieu d'une étiquette forcée.

---

## 7. Éthique, vie privée et sécurité

- **Pas de preuve :** aucun texte ne prouve son auteur ; le dossier le dit explicitement.
- **Pas d'accusation sur le style :** argot, fautes, emojis, français soigné ou vitesse ne comptent pas comme preuves.
- **Données minimales :** seulement le texte, et, si l'interface les mesure, le temps de réponse et le nombre de
  caractères tapés / collés. Pas de suivi des touches, des onglets ou de la souris. Le visiteur en est informé.
- **Données absentes ≠ indice :** si l'interface ne mesure rien, rien n'est déduit.
- **Sortie libre :** quitter ne donne jamais de verdict et n'est pas un indice.
- **Secret :** la clé Groq n'est jamais écrite dans le code, les logs ou les fichiers (Secrets Colab ou variable
  d'environnement). Un bug de la version précédente affichait le début de la clé : corrigé.
- **Sessions en mémoire :** rien n'est enregistré sur disque.

---

## 8. Robustesse et tests

35 tests automatiques (Groq et détecteur simulés) vérifient notamment : la limite de 5 à 8 réponses, la sortie
anticipée, le verdict « incertain », la panne du détecteur, la panne de Groq, les états GIF, le format de l'API,
que les chiffres du dossier viennent bien du moteur, que la clé n'apparaît nulle part, et que les seuils réglés
sont bien sauvegardés puis relus.

---

## 9. Intégration avec le frontend (GIF du détective)

Chaque réponse de l'API contient un champ `gif_state` :

| État | Sens |
|---|---|
| `searching` | il cherche des indices (accueil, tour neutre) |
| `thinking` | il réfléchit (méfiant, perplexe, réponse vide) |
| `have_idea` | nouvelle piste (rappel d'une réponse, relance) |
| `laughing` | blague légère, réponse drôle, tentative de manipulation déjouée |
| `verdict_ai` | conclusion : penche vers un texte généré |
| `verdict_human` | conclusion : penche vers un humain |
| `uncertain` | conclusion : indices insuffisants ou contradictoires |
| `quit` | le visiteur est parti |

Détails : `docs/FRONTEND_CONTRACT.md`.

---

## 10. Ce que nous avons corrigé (pour la partie « démarche » du rapport)

Au départ, deux notebooks Colab qui **ne communiquaient pas** : le chatbot n'utilisait pas le détecteur entraîné.
Principales corrections :
1. le détecteur affiné est maintenant branché au jeu ;
2. le seuil réglé était effacé à la sauvegarde finale : corrigé et vérifié automatiquement ;
3. le verdict mélangeait un pourcentage inventé par le LLM : supprimé ;
4. ajout de l'issue « incertain » et d'une règle de décision documentée ;
5. la clé Groq était partiellement affichée : corrigé ;
6. des indices injustes (argot = humain, français soigné = IA) ont été retirés ;
7. projet transformé en fichiers Python versionnés sur GitHub, avec tests automatiques et un notebook « tout exécuter » pour le jury.

Liste complète : `docs/AUDIT_AND_DETECTION.md`.

---

## 10 bis. Ressources et coût (à mentionner dans le rapport)

- Le backend complet a besoin d'environ **1,5 à 2 Go de mémoire** (modèle CamemBERTa + PyTorch).
- Les hébergeurs gratuits offrent **512 Mo** (Render) ou exigent un abonnement (Hugging Face PRO, 9 $/mois, pour les
  Spaces Docker) ou une carte bancaire (Google Cloud Run). Une version toujours en ligne coûterait **9 à 25 $/mois**.
- Choix de l'équipe : **zéro coût**. Le chatbot tourne dans Google Colab ; le jury lance le notebook et obtient un lien
  qui ouvre la page du détective. Inconvénient : le lien n'existe que pendant que Colab tourne.
- Piste : version ONNX quantifiée du détecteur (~115 Mo) pour tenir dans une offre gratuite.

## 11. Limites et perspectives

**Limites**
- Poids et règle de décision réglés à la main, non calibrés sur de vraies parties.
- Détecteur peu fiable sur les humains qui écrivent un français soigné.
- Un humain qui recopie au clavier une réponse d'IA échappe à l'indice « texte collé ».
- Sessions perdues si le serveur redémarre.

**Perspectives**
- Collecter de vraies réponses à l'événement (humains + réponses écrites avec un chatbot) pour recalibrer.
- Ajouter un indice de **cohérence de style** entre les réponses d'un même visiteur (pour le cas « humain aidé »).
- Mesurer le taux d'accusations à tort sur de vrais visiteurs et l'afficher.
- Stocker les sessions (Redis) pour supporter plusieurs serveurs.

---

## 12. Plan de slides proposé (10 min)

1. **Titre** — Inspecteur Turing, « To IA or not to BE », équipe.
2. **Le problème** — textes IA partout ; détecteurs présentés comme fiables, mais ils accusent à tort.
3. **Notre idée** — un détective drôle qui enquête… et qui avoue quand il ne sait pas.
4. **Démo en direct** (2–3 min) — une partie humaine, puis une avec réponses collées depuis un chatbot.
5. **Comment ça marche** — schéma : les mots (Groq) vs les chiffres (moteur d'indices).
6. **Le détecteur** — CamemBERTa affiné sur des réponses courtes ; tableau avant/après.
7. **L'honnêteté** — les accusations à tort mesurées → zone de doute, verdict « incertain », confiance limitée.
8. **Le personnage** — ton, garde-fous, résistance à la manipulation, GIF.
9. **Éthique et robustesse** — données minimales, sortie libre, secret, 35 tests, secours si panne.
10. **Limites et suite** — calibration sur vraies parties, cohérence de style.
11. **Merci / questions.**

**Conseils démo :** préparer un plan B (vidéo ou captures) au cas où le réseau ou Colab tombe ; vérifier
`/health` juste avant ; garder 2 ou 3 réponses ChatGPT prêtes à coller.

---

## 13. Plan de rapport proposé

1. Introduction (défi, problématique, objectifs)
2. État de l'art rapide : détection de textes générés (classifieurs, perplexité) et leurs limites
3. Conception de l'expérience (déroulé, personnage, frontend et GIF)
4. Architecture technique (schéma, séparation mots / chiffres, API)
5. Le détecteur : données, entraînement, seuils, résultats (tableau § 6.3 ou nouveaux chiffres)
6. Combinaison des indices et règle de décision (§ 6.5)
7. Éthique, vie privée, sécurité (§ 7)
8. Tests et robustesse (§ 8)
9. Mise en ligne (README § 8 et section « Pour le jury »)
10. Limites, perspectives, conclusion
11. Annexes : exemple de dossier final, format de l'API, liste des corrections

---

## 14. Questions probables du jury (et réponses courtes)

- **« Votre détecteur est-il fiable ? »** — Pas assez pour accuser quelqu'un, et nous l'avons mesuré : il accuse
  souvent à tort les humains qui écrivent bien. C'est pourquoi il n'est qu'un indice et que le jeu peut répondre
  « incertain ».
- **« Pourquoi ne pas laisser le LLM juger ? »** — Il peut inventer un score. Chez nous, il n'en voit et n'en
  produit aucun.
- **« Que collectez-vous ? »** — Le texte, et si l'interface les mesure, le temps de réponse et la part collée.
  Rien n'est stocké après la session.
- **« Et si un humain se fait aider par une IA ? »** — Les réponses mélangées donnent des indices contradictoires,
  donc « incertain ». Détecter finement ce cas est une perspective.
- **« Et si Groq tombe pendant la démo ? »** — Le détective continue avec ses répliques de secours (testé).

---

## 15. Petit glossaire

- **LLM** : grand modèle de langage (ici via Groq), qui génère du texte.
- **CamemBERTa** : modèle de langue français utilisé ici comme classifieur humain / IA.
- **Affinage (fine-tuning)** : réentraîner un modèle existant sur des données plus proches de notre usage.
- **AUC** : capacité à séparer les deux classes (1 = parfait, 0.5 = hasard).
- **Faux positif** : un humain classé « IA » à tort.
- **Seuil** : valeur de probabilité à partir de laquelle on compte un indice.
- **API** : l'interface par laquelle le site web parle au serveur.
