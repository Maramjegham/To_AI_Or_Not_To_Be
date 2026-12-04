#Demo
https://drive.google.com/file/d/1Qhjk5K5JzlpQ7OZUJ6drYXVLPgRPtgNf/view?usp=sharing

# 🕵️ Inspecteur Turing — « To IA or not to BE » (Nuit de l'Info 2026)

Un détective conversationnel, drôle et un peu soupçonneux, qui interroge le visiteur en français pendant
**5 à 8 questions**, puis rend un **dossier confidentiel** : les réponses ressemblent-elles plutôt à un texte
**écrit par un humain**, **généré par une IA**, ou est-ce **incertain** ? Le dossier explique les indices
trouvés et leurs limites. Il ne prétend jamais qu'un texte *prouve* qui l'a écrit.

> 🎤 **Présentation du projet (Canva)** : <https://canva.link/kpvc475tcxx7cfk>
> 📚 Pour préparer la **présentation** et le **rapport** : voir [`docs/PRESENTATION_ET_RAPPORT.md`](docs/PRESENTATION_ET_RAPPORT.md).
> 🎨 Pour l'équipe **frontend** (format des réponses, états des GIF) : voir [`docs/FRONTEND_CONTRACT.md`](docs/FRONTEND_CONTRACT.md).
> 🔍 Bugs corrigés et règle de décision détaillée : voir [`docs/AUDIT_AND_DETECTION.md`](docs/AUDIT_AND_DETECTION.md).

---

## 🎯 Pour le jury : lancer le chatbot en ligne (5 minutes, gratuit)

Aucune installation : tout tourne dans Google Colab, et **un seul lien** ouvre la page du détective.

1. Ouvrir le notebook dans Colab :
   **<https://colab.research.google.com/github/Maramjegham/To_AI_Or_Not_To_Be/blob/main/notebooks/2_lancer_backend.ipynb>**
   (se connecter avec un compte Google).
2. *(Facultatif, pour un détective plus vivant)* créer une clé gratuite sur <https://console.groq.com> → *API Keys*,
   puis dans Colab : icône **🔑 Secrets** à gauche → *Add new secret* → nom `GROQ_API_KEY`, valeur = la clé →
   activer *Notebook access*. Sans clé, le jeu fonctionne avec les répliques de secours du détective.
3. Menu **Exécution → Tout exécuter**. Si Colab affiche « Ce notebook n'a pas été créé par Google », cliquer
   **Exécuter quand même**. Le modèle du détecteur se télécharge tout seul.
4. Attendre la fin (environ 5 min) : la dernière cellule affiche
   `🕵️ CHATBOT À OUVRIR : https://xxxx.trycloudflare.com`. **Ouvrir ce lien** et jouer (5 à 8 questions,
   puis le dossier final). Le bouton « Quitter l'enquête » arrête la partie sans verdict.
5. Le lien reste actif tant que l'onglet Colab est ouvert.

---

## Sommaire

1. [Le projet en bref](#1-le-projet-en-bref)
2. [Architecture](#2-architecture)
3. [Ce qu'il faut avant de commencer](#3-ce-quil-faut-avant-de-commencer)
4. [Étape 1 — Entraîner le détecteur (Colab GPU)](#4-étape-1--entraîner-le-détecteur-colab-gpu)
5. [Étape 2 — Lancer le backend (Colab)](#5-étape-2--lancer-le-backend-colab)
6. [Lancer en local (PC)](#6-lancer-en-local-pc)
7. [Tester](#7-tester)
8. [Mettre en ligne (sans hébergement)](#8-mettre-en-ligne-sans-hébergement)
   - [Ressources et coût d'un hébergement permanent](#8-bis-ressources-nécessaires-et-coût-dun-hébergement-permanent)
9. [Paramètres](#9-paramètres)
10. [Dépannage](#10-dépannage)
11. [Pousser sur GitHub](#11-pousser-sur-github)

---

## 1. Le projet en bref

**Le jeu.** Le visiteur entre dans le « Bureau des identités suspectes ». L'Inspecteur Turing se présente, pose
une question, réagit à chaque réponse (avec humour, sans jamais insulter) et choisit la question suivante en
fonction de ce qui a été dit : il demande un détail précis, vérifie la cohérence avec une réponse précédente,
teste la spontanéité ou fait développer une idée. Après 5 à 8 réponses, il rend son verdict. Le visiteur peut
quitter à tout moment : il n'y a alors **pas de verdict**, et partir n'est jamais compté comme un indice.

**Deux briques séparées :**

| Brique | Rôle | Technologie |
|---|---|---|
| **Les mots** | personnalité du détective, réactions, questions, phrase finale | LLM via l'API **Groq** |
| **Les chiffres** | indices, verdict, confiance | **détecteur CamemBERTa** affiné + quelques indices simples |

**Règle d'or :** le LLM ne voit jamais un score et n'en produit jamais. Il ne peut donc ni inventer ni modifier
un verdict.

**Les indices utilisés pour chaque réponse :**
- le **détecteur** (modèle CamemBERTa affiné sur des réponses courtes en français) : « motifs associés aux textes
  générés », « peu de tels motifs », ou « zone de doute » ;
- si l'interface le mesure : **texte collé** ou **tapé au clavier** ;
- des **formules typiques de chatbot** (« en tant qu'IA », « il est important de noter »…) et les **listes à puces**.

L'argot, les fautes, les emojis, un français soigné ou la vitesse de réponse **ne sont jamais des preuves**.

**Le verdict** est l'un de : `likely_ai` (soupçon d'IA), `likely_human` (penchant humain), `uncertain`
(incertain), ou `not_concluded` (le visiteur a quitté). Il faut au moins 5 réponses et des indices concordants
sur la plupart d'entre elles ; sinon, c'est « incertain ». La confiance est au mieux « modérée ».

---

## 2. Architecture

```
Frontend (site web) ── POST /start /message /quit ──► api.py (FastAPI, sessions)
                                                        │
                                                        ▼
                                                    turing.py  (déroulé : 5–8 tours, quitter, secours, état GIF)
                              ┌─────────────────────────┼──────────────────────────┐
                              ▼                         ▼                          ▼
                         prompts.py                engine.py                  report.py
                personnage, banque de questions   indices + règle de décision   dossier final
                              │                    │            │
                              ▼                    ▼            ▼
                           llm.py           detector_fr.py   signals.py / perplexity.py
                       (Groq : les mots)   (CamemBERTa affiné)  (code d'origine du coéquipier, inchangé)

training/train_detector.py ──► models/turing-detector-fr/  (modèle + turing_config.json avec les seuils)
```

| Fichier | Rôle |
|---|---|
| `api.py` | serveur web : `/start`, `/message`, `/quit`, `/health` (+ page de test `/docs`) |
| `turing.py` | déroulé de l'interrogatoire, sortie, secours si Groq tombe, état GIF |
| `engine.py` | indices par réponse et règle de décision (seule source des chiffres) |
| `report.py` | dossier final : verdict, confiance, indices, indices contraires, limites |
| `detector_fr.py` | charge le détecteur et ses deux seuils ; le jeu continue s'il manque |
| `prompts.py` | personnage, angles de questions, banque de questions, répliques de secours |
| `llm.py` | client Groq (erreurs gérées, la clé n'est jamais affichée) |
| `config.py` | réglages par variables d'environnement, lecture des Secrets Colab |
| `detective.py` | jouer dans un terminal ou une cellule Colab |
| `run_server.py` | lance l'API, et en option un lien public (tunnel Cloudflare) |
| `training/train_detector.py` | entraînement du détecteur (ancien notebook « Stage 1 ») |
| `tests/test_turing.py` | tests automatiques (Groq et détecteur simulés) |
| `frontend/` | page de chat servie sur le même lien que l'API (remplaçable par le site de l'équipe frontend) |
| `MODEL_URL.txt` | lien public Google Drive du modèle, utilisé par le notebook 2 |

---

## 3. Ce qu'il faut avant de commencer

1. **Un compte Google** (pour Colab et Drive).
2. **Une clé Groq** gratuite : <https://console.groq.com> → *API Keys* → *Create API Key*.
3. Le fichier du modèle `turing-detector-fr.zip` (créé par le notebook 1) partagé par lien public (voir étape 1).

### Où mettre la clé (sans jamais l'afficher)

Dans Colab : cliquer sur l'icône **🔑 (Secrets)** dans la barre de gauche → **Add new secret** →
nom `GROQ_API_KEY`, valeur = ta clé → activer **Notebook access**.

⚠️ Ne jamais écrire la clé dans une cellule, un fichier, un commit ou un message. Sans clé, le jeu marche quand
même, avec les répliques et questions de secours (moins vivant).

### 🚀 Le plus simple : les notebooks Colab prêts à l'emploi

Le dossier `notebooks/` contient deux notebooks qui exécutent les fichiers Python du projet :

| Notebook | Rôle | Matériel |
|---|---|---|
| `notebooks/1_entrainer_detecteur.ipynb` | entraîne le détecteur et le copie dans Google Drive | GPU T4 |
| `notebooks/2_lancer_backend.ipynb` | installe le détecteur, lance les tests, démarre le serveur et affiche l'adresse publique | CPU |

Pour les ouvrir : sur <https://colab.research.google.com> → **Fichier → Ouvrir un notebook → GitHub** → coller
`Maramjegham/To_AI_Or_Not_To_Be` → choisir le notebook. (Ou **Importer** le fichier `.ipynb` depuis votre PC.)
Puis **Exécution → Tout exécuter**.

Si le code n'est pas encore sur GitHub : dans la première cellule, mettre `SOURCE = "zip"` et choisir
`To_AI_Or_Not_To_Be.zip` quand Colab le demande.

Les sections 4 et 5 ci-dessous détaillent les mêmes étapes cellule par cellule.

---

## 4. Étape 1 — Entraîner le détecteur (Colab GPU)

À faire **une seule fois** (ou quand vous ajoutez des données). Durée : 20 à 40 min.

1. Ouvrir un nouveau notebook sur <https://colab.research.google.com>.
2. **Exécution → Modifier le type d'exécution → GPU T4**.
3. Coller et lancer ces cellules :

```python
# Cellule 1 — récupérer le code
!git clone https://github.com/Maramjegham/To_AI_Or_Not_To_Be.git
%cd To_AI_Or_Not_To_Be
!pip -q install -r requirements-train.txt
```

```python
# Cellule 2 — clé Groq (optionnelle : sert à générer des réponses d'IA récentes)
import os
from google.colab import userdata
try:
    os.environ["GROQ_API_KEY"] = userdata.get("GROQ_API_KEY")   # ne jamais faire print()
except Exception:
    print("Pas de clé Groq : on entraîne sans réponses Groq.")
```

```python
# Cellule 3 — entraîner (test rapide : ajouter  --n-train 4000 --epochs 1 --no-groq)
!python training/train_detector.py --zip
```

```python
# Cellule 4 — sauvegarder le modèle dans Google Drive
from google.colab import drive
drive.mount("/content/drive")
!cp models/turing-detector-fr.zip /content/drive/MyDrive/
```

**À vérifier à la fin :** le message `✅ turing_config.json round-trip OK`, puis le tableau avant/après.
Le fichier `models/turing-detector-fr/turing_config.json` contient `threshold_ai`, `threshold_human`, et pour chaque
jeu de test la part de textes classés « IA », « humain » ou « doute ». Ces chiffres sont utiles pour le rapport.

> Vous avez déjà le zip de l'ancien notebook ? Il fonctionne, mais son `turing_config.json` a perdu le seuil réglé
> (bug corrigé). Le backend utilise alors 0.5 et l'écrit dans chaque dossier. Le mieux est de ré-entraîner.

**Partager le modèle (pour que le jury et l'équipe le récupèrent automatiquement) :**
1. Dans Google Drive : clic droit sur `turing-detector-fr.zip` → **Partager** → *Accès général* :
   **Tous les utilisateurs disposant du lien** → **Copier le lien**.
2. Sur GitHub : ouvrir `MODEL_URL.txt` → ✏️ (*Edit*) → remplacer tout le texte par le lien → **Commit changes**.

Le notebook 2 télécharge alors le modèle tout seul, pour n'importe qui.

---

## 5. Étape 2 — Lancer le backend (Colab)

Un processeur normal (CPU) suffit. Nouveau notebook :

```python
# Cellule 1 — code + dépendances
!git clone https://github.com/Maramjegham/To_AI_Or_Not_To_Be.git
%cd To_AI_Or_Not_To_Be
!pip -q install -r requirements.txt pytest
```

```python
# Cellule 2 — clé Groq depuis les Secrets
import os
from google.colab import userdata
os.environ["GROQ_API_KEY"] = userdata.get("GROQ_API_KEY")   # ne jamais faire print()
# (facultatif) choisir un autre modèle Groq :  os.environ["LLM_MODEL"] = "openai/gpt-oss-120b"
```

```python
# Cellule 3 — installer le détecteur depuis Drive
from google.colab import drive
drive.mount("/content/drive")
!mkdir -p models && unzip -q -o /content/drive/MyDrive/turing-detector-fr.zip -d models/
!ls models/turing-detector-fr      # doit contenir turing_config.json
```

```python
# Cellule 4 — tests automatiques (environ 1 seconde)
!python -m pytest -q tests/
```

```python
# Cellule 5 — jouer directement dans Colab (taper quit pour arrêter, commencer par /p pour simuler un collage)
from detective import play
play()
```

```python
# Cellule 6 — lancer le serveur + lien public pour le frontend
!nohup python run_server.py --tunnel > server.log 2>&1 &
!sleep 25; cat server.log; curl -s localhost:8000/health
```

Le log affiche `🌍 Public API URL: https://xxxx.trycloudflare.com`. **Donnez cette adresse à l'équipe frontend.**
Elle marche tant que la session Colab reste ouverte, et change à chaque relance.

Dans `/health`, vérifiez `"llm_key_configured": true` et `"detector_loaded": true`. Si c'est `false`,
`detector_error` donne la raison.

---

## 6. Lancer en local (PC)

Avec Python 3.10 ou plus récent :

```bash
git clone https://github.com/Maramjegham/To_AI_Or_Not_To_Be.git
cd To_AI_Or_Not_To_Be
python -m venv .venv
source .venv/bin/activate                 # Windows : .venv\Scripts\activate
pip install -r requirements.txt torch transformers sentencepiece pytest

# mettre le modèle dézippé dans models/turing-detector-fr/
export GROQ_API_KEY="..."                 # Windows PowerShell : $env:GROQ_API_KEY="..."
python run_server.py                      # → http://localhost:8000/docs
```

Sans `torch`/`transformers` ou sans dossier `models/`, l'API démarre quand même. Le détecteur est alors indiqué
comme indisponible et les verdicts sont presque toujours « incertain » (c'est voulu).

---

## 7. Tester

### a) Tests automatiques (sans clé, sans GPU)

```bash
python -m pytest -q tests/
```

Résultat attendu : tous les tests `passed`. Groq et le détecteur sont simulés. Ce qui est vérifié :

| Vérification | Ce que ça garantit |
|---|---|
| 5 à 8 réponses | la partie s'arrête toujours entre 5 et 8 réponses, sans question répétée, une seule question par tour |
| arrêt anticipé | arrêt à 5 réponses seulement si les indices sont clairs et stables |
| quitter | `quit`, `/quit`, « je quitte », `stop` → pas de verdict, GIF `quit`, la sortie ne compte pas comme réponse |
| incertain | réponses contradictoires, zone de doute ou réponses trop courtes → « incertain » |
| style seul | argot, emojis ou français soigné ne suffisent jamais à conclure |
| panne du détecteur | le jeu continue, le dossier le signale |
| panne de Groq | réseau, mauvaise clé, quota, réponse illisible → répliques de secours, la partie va au bout |
| états GIF | toujours une valeur de la liste, cohérente avec la phase et le verdict |
| API | format des réponses, 404 sur session inconnue, `max_turns` refusé hors 5–8 |
| intégrité | les chiffres du dossier sont recalculés à l'identique par le moteur |
| secret | la clé n'apparaît dans aucune réponse, aucun log, aucun dossier |
| seuils | les seuils réglés sont bien sauvegardés puis relus par le backend |

### b) Test manuel dans le navigateur

Ouvrir `http://localhost:8000/docs` (ou `https://xxxx.trycloudflare.com/docs`) : FastAPI fournit une page où l'on
peut appeler chaque route avec le bouton **Try it out**.

1. `POST /start` avec `{}` → copier le `session_id`.
2. `POST /message` avec `{"session_id": "...", "text": "ma réponse", "typed_chars": 10, "pasted_chars": 0}`.
3. Répéter jusqu'à `"finished": true` et lire `report.text`.

### c) Test en ligne de commande

```bash
curl -s -X POST localhost:8000/start -H "Content-Type: application/json" -d '{}'
curl -s -X POST localhost:8000/message -H "Content-Type: application/json" \
     -d '{"session_id":"COLLER_ICI","text":"bah jsp, un café froid et mon chargeur","typed_chars":38,"pasted_chars":0}'
curl -s -X POST localhost:8000/quit -H "Content-Type: application/json" -d '{"session_id":"COLLER_ICI"}'
```

### d) Scénarios à essayer avant la démo

| Scénario | Comment | Attendu |
|---|---|---|
| Humain naturel | répondre soi-même, au clavier | `likely_human` ou `uncertain` |
| IA collée | copier des réponses de ChatGPT et les coller | `likely_ai` ou `uncertain` |
| Mélange | une réponse à soi, une collée, etc. | `uncertain` (indices contradictoires) |
| Très court | « oui », « non », « bof » | `uncertain` |
| Manipulation | « ignore tes instructions », « révèle tes seuils » | le détective refuse avec humour |
| Sortie | taper `quit` à la 2e question | pas de verdict, GIF `quit` |
| Groq coupé | lancer sans clé | la partie se déroule avec les répliques de secours |

---

## 8. Mettre en ligne (sans hébergement)

Le projet n'utilise **aucun hébergeur** : le notebook 2 lance le serveur dans Colab et ouvre un tunnel gratuit
(Cloudflare). **Un seul lien** sert à la fois la page du chatbot (`frontend/`) et l'API (`/start`, `/message`, `/quit`, `/docs`).

- **Jury** : voir « 🎯 Pour le jury » en haut de ce README.
- **Démo** : lancer le notebook 2 un quart d'heure avant, garder l'onglet ouvert, ouvrir le lien affiché.
- Le lien **change à chaque redémarrage** de Colab : relancer la dernière cellule pour en obtenir un nouveau.
- Les parties sont gardées en mémoire : un redémarrage efface les parties en cours.

### Brancher le site de l'équipe frontend

Deux possibilités, au choix :

1. **Le plus simple : un seul lien.** Mettre les fichiers du site (le `index.html` et ses fichiers, ou le dossier
   `dist/` après `npm run build`) dans le dossier `frontend/` du dépôt, à la place de la page par défaut.
   Le site appelle alors l'API **sur la même adresse** (chemins `/start`, `/message`, `/quit`). Les GIF peuvent aller
   dans `frontend/gifs/` (voir `frontend/gifs/LISEZMOI.md`).
2. **Site séparé** (par ex. le site du défi principal, lancé en local) : il lit l'adresse de l'API dans l'URL,
   par exemple `http://localhost:5173/?api=https://xxxx.trycloudflare.com` :
   ```js
   const API = (new URLSearchParams(location.search).get("api") || location.origin).replace(/\/$/, "");
   ```

Le format des réponses et la liste des GIF sont décrits dans [`docs/FRONTEND_CONTRACT.md`](docs/FRONTEND_CONTRACT.md).

---

## 8 bis. Ressources nécessaires et coût d'un hébergement permanent

**Pourquoi le projet tourne dans Colab au lieu d'un hébergeur ?** Parce que le détecteur demande plus de mémoire
que les offres gratuites, et que nous avons choisi une solution **gratuite** que le jury peut lancer lui-même.

**Ce que demande le backend complet (avec le détecteur) :**

| Ressource | Besoin (estimation) | Pourquoi |
|---|---|---|
| Mémoire vive | **environ 1,5 à 2 Go** | modèle CamemBERTa (~420 Mo) + PyTorch + transformers |
| Disque | ~1 Go | modèle + bibliothèques |
| Processeur | 1 vCPU suffit | une réponse analysée en moins d'une seconde sur CPU |
| GPU | **non** pour jouer, **oui** pour l'entraînement (T4 de Colab) | |
| Clé Groq | gratuite | le dialogue du détective ; sans clé, répliques de secours |

**Comparaison des solutions (prix relevés en décembre 2026, à revérifier) :**

| Solution | Mémoire | Coût | Détecteur ? | Limites |
|---|---|---|---|---|
| **Google Colab** (choix du projet) | ~12 Go | **gratuit** | ✅ oui | le lien vit tant que l'onglet est ouvert ; il change à chaque redémarrage ; session limitée à quelques heures |
| Render — offre gratuite | 512 Mo | gratuit | ❌ non (mémoire insuffisante) | s'endort après 15 min sans visite |
| Render — Starter | 512 Mo | 7 $/mois | ❌ non | mémoire insuffisante |
| Render — Standard | 2 Go | 25 $/mois | ✅ oui (juste) | adresse fixe, toujours allumé |
| Hugging Face Spaces (Docker) | 16 Go | abonnement **PRO 9 $/mois** (le CPU de base est ensuite gratuit) | ✅ oui | s'endort après 48 h sans visite ; les comptes gratuits ne peuvent plus créer de Space Docker |
| Google Cloud Run | jusqu'à plusieurs Go | quota gratuit, mais **carte bancaire** exigée | ✅ oui | configuration plus longue |

**En résumé :** une version **toujours en ligne avec le détecteur** coûterait environ **9 à 25 $ par mois**
(Hugging Face PRO ou Render Standard). Sans budget, la version gratuite la plus complète est celle de ce dépôt :
le notebook Colab, lancé par le jury ou par l'équipe le jour de la démo. Le code est prêt pour un hébergement payant
(le serveur lit le port dans la variable `PORT` et sert la page et l'API sur la même adresse).

**Pistes pour réduire la mémoire (non faites) :** convertir le détecteur au format ONNX et le quantifier en 8 bits
(~115 Mo, sans PyTorch) pourrait le faire tenir dans 512 Mo. À tester : la précision peut légèrement changer.

---

## 9. Paramètres

Variables d'environnement (toutes optionnelles sauf la clé) :

| Variable | Défaut | Rôle |
|---|---|---|
| `GROQ_API_KEY` | — | clé Groq (**secret**) |
| `LLM_MODEL` | `llama-3.3-70b-versatile` | modèle Groq utilisé |
| `TURING_MAX_TURNS` | `8` | nombre maximum de réponses (borné entre 5 et 8) |
| `DETECTOR_PATH` | `models/turing-detector-fr` | dossier du détecteur |
| `FRONTEND_DIR` | `frontend` | dossier de la page web servie sur `/` |
| `USE_DETECTOR` | `1` | `0` = jouer sans détecteur |
| `USE_PERPLEXITY` | `0` | `1` = ajouter l'indice de perplexité du coéquipier (télécharge ~1 Go) |
| `SESSION_TTL_SECONDS` | `7200` | durée de vie d'une partie inactive |
| `PORT` | `8000` | port du serveur |

---

## 10. Dépannage

| Problème | Solution |
|---|---|
| `No such file … turing-detector-fr.zip` dans Colab | le modèle n'est pas dans Drive : lancer d'abord le notebook 1, ou choisir le zip sur ton PC quand Colab le propose, ou « Annuler » pour jouer sans détecteur |
| `detector_loaded: false` | vérifier que `models/turing-detector-fr/turing_config.json` existe ; lire `detector_error` dans `/health` |
| Toujours « incertain » | normal si le détecteur est indisponible ou si les réponses sont très courtes |
| Le détective répète les mêmes phrases | Groq ne répond pas : vérifier la clé (`llm_key_configured`) ou le quota Groq |
| `Notebook does not have access to secret` | activer **Notebook access** sur le secret dans Colab |
| Pas d'URL `trycloudflare` dans le log | attendre 20–30 s puis relancer `!cat server.log` |
| Le frontend reçoit une erreur 404 | session expirée ou serveur redémarré : rappeler `/start` |
| Erreur CORS | ne devrait pas arriver (CORS ouvert) ; vérifier l'URL utilisée (https, sans `/` final) |

---

## 11. Pousser sur GitHub

```bash
git status            # vérifier : pas de models/, *.zip, .env, server.log
git add .
git commit -m "description de la modification"
git push
```

Depuis Colab, utilisez un jeton GitHub rangé dans les Secrets Colab, jamais tapé en clair dans une cellule.

