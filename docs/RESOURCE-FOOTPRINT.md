# Empreinte de ressources de WATCH

Mesure du 21 juillet 2026 dans une VM Ubuntu Server 24.04.3, 2 vCPU et 2 Gio de RAM. Ces valeurs
sont des ordres de grandeur, pas des garanties contractuelles : le volume de logs, la rétention,
la cardinalité des IP et les analyses OpenAI font varier la charge.

## Mesures observées

| Mesure | Nginx | Apache 2.4 |
|---|---:|---:|
| Mémoire courante du service WATCH (`systemd`) | 27,8 Mio | 28,4 Mio |
| Pic mémoire du service WATCH | 28,2 Mio | 28,7 Mio |
| Tâches du service | 11 | 11 |
| Base SQLite après le smoke test | 60 Kio | 60 Kio |
| Journal dédié après le smoke test | 25 Kio | moins de 1 Kio |

Le RSS annoncé par le runtime Node était plus conservateur, environ 82 Mio. Pour dimensionner un
petit VPS, retenir **100 Mio de RAM disponible pour WATCH** laisse une marge raisonnable au-dessus
de la mesure système actuelle. Le précontrôle bloque sous 512 Mio de RAM totale et recommande au
moins 1 Gio pour que WATCH ne concurrence pas les services hébergés.

## Bande passante et disque

- le collecteur lit un fichier local et n'envoie aucun log brut vers un service distant ;
- la consultation du dashboard consomme uniquement les réponses HTTP demandées par le navigateur ;
- une analyse OpenAI ponctuelle envoie un dossier borné et expurgé, jamais la base complète ;
- les query strings, cookies, corps et en-têtes d'autorisation ne sont pas conservés ;
- la rétention brute est de 90 jours par défaut et le journal dédié est compressé/roté quotidiennement.

Avant production, un test d'endurance devra mesurer CPU, croissance SQLite et latence du site à
10, 100 et 1 000 requêtes par seconde, puis fixer des seuils de protection adaptés au VPS cible.
