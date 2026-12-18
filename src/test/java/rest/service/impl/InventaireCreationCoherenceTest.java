package rest.service.impl;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import dal.TEmplacement;
import dal.TFamille;
import dal.TFamilleStock;
import dal.TInventaire;
import dal.TInventaireFamille;
import dal.TUser;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import javax.persistence.EntityManager;
import javax.persistence.TypedQuery;
import org.junit.jupiter.api.Test;
import rest.service.SessionHelperService;

/**
 * Creation d'inventaire a partir d'une liste de produits ({@code InventaireServiceImpl.create}), utilisee par «
 * Evaluation des ventes » et une vingtaine d'autres ecrans. Tenena, 17/12 : 338 s pour 5 932 produits, et la ligne
 * t_user de la creatrice verrouillee tout ce temps. Regles verifiees sur des milliers de cas tires au hasard (graine
 * fixe), contre une table de fiches de stock simulee (plusieurs emplacements, fiches desactivees, produits sans fiche,
 * stock nul, stock absent, listes de 0 a 4 500 produits) :
 * <ul>
 * <li>une ligne par produit ayant une fiche de stock active a l'emplacement de l'utilisateur, aucune pour les autres,
 * jamais deux pour un produit ; nombre rendu = nombre de lignes ;</li>
 * <li>chaque ligne : fiche de stock = celle du produit a cet emplacement, quantite theorique (int_NUMBER et
 * int_NUMBER_INIT) = stock disponible de la fiche, ligne active, a inventorier, rattachee a l'en-tete ; somme des
 * quantites = somme des stocks disponibles des fiches retenues ;</li>
 * <li>en-tete : nom, description, auteur, emplacement, type « emplacement », statut actif ; aucun en-tete laisse quand
 * aucune ligne n'est creee ;</li>
 * <li>cause du defaut : toutes les lectures de fiches de stock ont lieu avant la premiere ecriture (l'en-tete), par
 * lots de 1 000 produits au plus (et non une par produit) ; l'en-tete est ecrit avant les lignes.</li>
 * </ul>
 */
class InventaireCreationCoherenceTest {

    private static final long GRAINE = 18_1217L;
    private static final String[] EMPLACEMENTS = { "1", "2", "3" };

    /** fiche de stock simulee */
    private static final class Fiche {
        final String id;
        final String produit;
        final String emplacement;
        final String statut;
        final Integer dispo;

        Fiche(String id, String produit, String emplacement, String statut, Integer dispo) {
            this.id = id;
            this.produit = produit;
            this.emplacement = emplacement;
            this.statut = statut;
            this.dispo = dispo;
        }
    }

    /** journal des appels a l'EntityManager simule */
    private static final class Journal {
        final List<String> evenements = new ArrayList<>();
        final List<Object> persistes = new ArrayList<>();
        final List<Object> retires = new ArrayList<>();
        int lecturesFiches;
        int plusGrosLot;
    }

    private static TypedQuery<?> requete(String jpql, List<Fiche> table, Journal j) {
        Map<Object, Object> params = new HashMap<>();
        InvocationHandler h = (proxy, m, args) -> {
            switch (m.getName()) {
            case "setParameter":
                params.put(args[0], args[1]);
                return proxy;
            case "setMaxResults":
            case "setFlushMode":
            case "setHint":
            case "setLockMode":
                return proxy;
            case "getResultList": {
                j.lecturesFiches++;
                j.evenements.add("lecture");
                List<Object> out = new ArrayList<>();
                if (params.containsKey("ids")) {
                    // nouvelle forme : valeurs { fiche, produit, dispo } pour une liste de produits
                    assertTrue(jpql.contains("o.strSTATUT = 'enable'") && jpql.contains("IN :ids")
                            && jpql.contains("o.lgEMPLACEMENTID.lgEMPLACEMENTID = :empl"), jpql);
                    @SuppressWarnings("unchecked")
                    Collection<String> ids = (Collection<String>) params.get("ids");
                    j.plusGrosLot = Math.max(j.plusGrosLot, ids.size());
                    for (Fiche f : table) {
                        if (ids.contains(f.produit) && f.emplacement.equals(params.get("empl"))
                                && "enable".equals(f.statut)) {
                            out.add(new Object[] { f.id, f.produit, f.dispo });
                        }
                    }
                } else {
                    // ancienne forme : une fiche (entite) par produit
                    j.plusGrosLot = Math.max(j.plusGrosLot, 1);
                    for (Fiche f : table) {
                        if (f.produit.equals(params.get(1)) && f.emplacement.equals(params.get(2))
                                && "enable".equals(f.statut)) {
                            out.add(fiche(f.id, f.produit, f.emplacement, f.dispo));
                            break;
                        }
                    }
                }
                return out;
            }
            default:
                throw new UnsupportedOperationException("requete : " + m.getName());
            }
        };
        return (TypedQuery<?>) Proxy.newProxyInstance(TypedQuery.class.getClassLoader(),
                new Class<?>[] { TypedQuery.class }, h);
    }

    private static TFamille famille(String id) {
        TFamille f = new TFamille();
        f.setLgFAMILLEID(id);
        return f;
    }

    private static TFamilleStock fiche(String id, String produit, String emplacement, Integer dispo) {
        TFamilleStock s = new TFamilleStock();
        s.setLgFAMILLESTOCKID(id);
        s.setLgFAMILLEID(famille(produit));
        TEmplacement e = new TEmplacement();
        e.setLgEMPLACEMENTID(emplacement);
        s.setLgEMPLACEMENTID(e);
        s.setIntNUMBERAVAILABLE(dispo);
        return s;
    }

    private static EntityManager em(List<Fiche> table, Journal j) {
        Map<String, Fiche> parId = new HashMap<>();
        table.forEach(f -> parId.put(f.id, f));
        InvocationHandler h = (proxy, m, args) -> {
            switch (m.getName()) {
            case "createQuery":
                return requete((String) args[0], table, j);
            case "persist":
                j.evenements.add(args[0] instanceof TInventaire ? "entete" : "ligne");
                j.persistes.add(args[0]);
                return null;
            case "remove":
                j.evenements.add("retrait");
                j.retires.add(args[0]);
                return null;
            case "flush":
                j.evenements.add("flush");
                return null;
            case "getReference":
            case "find": {
                String id = (String) args[1];
                if (args[0] == TFamille.class) {
                    return famille(id);
                }
                if (args[0] == TFamilleStock.class) {
                    Fiche f = parId.get(id);
                    return fiche(id, f.produit, f.emplacement, f.dispo);
                }
                throw new UnsupportedOperationException("reference : " + args[0]);
            }
            default:
                throw new UnsupportedOperationException("em : " + m.getName());
            }
        };
        return (EntityManager) Proxy.newProxyInstance(EntityManager.class.getClassLoader(),
                new Class<?>[] { EntityManager.class }, h);
    }

    private static InventaireServiceImpl service(EntityManager em, TUser user) throws Exception {
        InventaireServiceImpl s = new InventaireServiceImpl();
        SessionHelperService session = (SessionHelperService) Proxy.newProxyInstance(
                SessionHelperService.class.getClassLoader(), new Class<?>[] { SessionHelperService.class },
                (p, m, a) -> {
                    if ("getCurrentUser".equals(m.getName())) {
                        return user;
                    }
                    throw new UnsupportedOperationException(m.getName());
                });
        poser(s, "em", em);
        poser(s, "sessionHelperService", session);
        return s;
    }

    private static void poser(Object o, String champ, Object v) throws Exception {
        Field f = InventaireServiceImpl.class.getDeclaredField(champ);
        f.setAccessible(true);
        f.set(o, v);
    }

    /** un cas tire au hasard : table de fiches, liste de produits, utilisateur */
    private static void unCas(Random r, int taille) throws Exception {
        String empl = EMPLACEMENTS[r.nextInt(EMPLACEMENTS.length)];
        List<Fiche> table = new ArrayList<>();
        Set<String> produits = new LinkedHashSet<>();
        Map<String, Fiche> attendu = new HashMap<>();
        int numero = 0;
        for (int i = 0; i < taille; i++) {
            String produit = "P" + r.nextInt(1_000_000) + "-" + i;
            produits.add(produit);
            int sorte = r.nextInt(10);
            Integer dispo = r.nextInt(12) == 0 ? null : r.nextInt(6) == 0 ? 0 : r.nextInt(500);
            // fiches aux autres emplacements (actives ou non) : jamais retenues
            for (String autre : EMPLACEMENTS) {
                if (!autre.equals(empl) && r.nextBoolean()) {
                    table.add(new Fiche("S" + (numero++), produit, autre, r.nextBoolean() ? "enable" : "disable",
                            r.nextInt(300)));
                }
            }
            if (sorte == 0) {
                continue; // aucune fiche a l'emplacement
            }
            if (sorte == 1) {
                table.add(new Fiche("S" + (numero++), produit, empl, "disable", r.nextInt(300)));
                continue; // fiche desactivee
            }
            Fiche f = new Fiche("S" + (numero++), produit, empl, "enable", dispo);
            table.add(f);
            attendu.put(produit, f);
        }
        java.util.Collections.shuffle(table, r);

        TEmplacement e = new TEmplacement();
        e.setLgEMPLACEMENTID(empl);
        TUser user = new TUser();
        user.setLgUSERID("U" + r.nextInt(100));
        user.setLgEMPLACEMENTID(e);

        Journal j = new Journal();
        String nom = "Inventaire évaluation des ventes du 01/09/2026 au " + (10 + r.nextInt(18)) + "/12/2026";
        int rendu = service(em(table, j), user).create(produits, nom);

        String cas = "taille " + taille + ", emplacement " + empl + ", attendu " + attendu.size();
        List<TInventaireFamille> lignesCreees = new ArrayList<>();
        List<TInventaire> entetes = new ArrayList<>();
        for (Object o : j.persistes) {
            if (o instanceof TInventaireFamille) {
                lignesCreees.add((TInventaireFamille) o);
            } else if (o instanceof TInventaire) {
                entetes.add((TInventaire) o);
            }
        }
        assertEquals(attendu.size(), rendu, "nombre rendu, " + cas);
        assertEquals(attendu.size(), lignesCreees.size(), "nombre de lignes, " + cas);

        long sommeLignes = 0;
        long sommeFiches = 0;
        Set<String> vus = new LinkedHashSet<>();
        for (TInventaireFamille l : lignesCreees) {
            String produit = l.getLgFAMILLEID().getLgFAMILLEID();
            Fiche f = attendu.get(produit);
            assertNotNull(f, "ligne pour un produit sans fiche active a l'emplacement : " + produit + ", " + cas);
            assertTrue(vus.add(produit), "deux lignes pour " + produit + ", " + cas);
            assertEquals(f.id, l.getLgFAMILLESTOCKID().getLgFAMILLESTOCKID(), "fiche de stock de " + produit);
            assertEquals(f.dispo, l.getIntNUMBER(), "quantite theorique de " + produit);
            assertEquals(f.dispo, l.getIntNUMBERINIT(), "quantite initiale de " + produit);
            assertEquals("enable", l.getStrSTATUT());
            assertEquals(Boolean.TRUE, l.getBoolINVENTAIRE());
            assertEquals("", l.getStrUPDATEDID());
            assertEquals(1, entetes.size(), cas);
            assertTrue(l.getLgINVENTAIREID() == entetes.get(0), "ligne rattachee a l'en-tete");
            assertEquals(entetes.get(0).getDtCREATED(), l.getDtCREATED());
            sommeLignes += l.getIntNUMBER() == null ? 0 : l.getIntNUMBER();
            sommeFiches += f.dispo == null ? 0 : f.dispo;
        }
        assertEquals(sommeFiches, sommeLignes, "somme des quantites, " + cas);

        int entetesRestants = entetes.size() - (int) j.retires.stream().filter(o -> o instanceof TInventaire).count();
        if (attendu.isEmpty()) {
            assertEquals(0, entetesRestants, "aucun en-tete sans ligne, " + cas);
        } else {
            assertEquals(1, entetes.size(), cas);
            TInventaire t = entetes.get(0);
            assertEquals(nom, t.getStrNAME());
            assertEquals(nom, t.getStrDESCRIPTION());
            assertTrue(t.getLgUSERID() == user, "auteur");
            assertEquals(empl, t.getLgEMPLACEMENTID().getLgEMPLACEMENTID());
            assertEquals("emplacement", t.getStrTYPE());
            assertEquals("enable", t.getStrSTATUT());
            assertNotNull(t.getDtCREATED());
            assertEquals(t.getDtCREATED(), t.getDtUPDATED());
        }

        // cause du defaut : lectures toutes avant la premiere ecriture, par lots, en-tete ecrit avant les lignes
        int premiereEcriture = j.evenements.indexOf("entete");
        int derniereLecture = j.evenements.lastIndexOf("lecture");
        if (premiereEcriture >= 0) {
            assertTrue(derniereLecture < premiereEcriture,
                    "lecture de fiche apres l'ecriture de l'en-tete (verrou t_user garde, flush a chaque produit), "
                            + cas);
            int premiereLigne = j.evenements.indexOf("ligne");
            assertTrue(premiereLigne < 0 || premiereEcriture < premiereLigne, "en-tete avant les lignes, " + cas);
        }
        assertTrue(j.plusGrosLot <= 1000, "lot de plus de 1 000 produits : " + j.plusGrosLot);
        int lotsMax = (taille + 999) / 1000;
        assertTrue(j.lecturesFiches <= lotsMax, "lectures de fiches : " + j.lecturesFiches + " pour " + taille
                + " produits (au plus " + lotsMax + "), " + cas);
        assertFalse(taille > 0 && j.lecturesFiches == 0, "aucune lecture, " + cas);
    }

    @Test
    void creationAuHasard() throws Exception {
        Random r = new Random(GRAINE);
        for (int i = 0; i < 3000; i++) {
            int taille = r.nextInt(20) == 0 ? 0
                    : r.nextInt(8) == 0 ? 1 : r.nextInt(5) == 0 ? 900 + r.nextInt(1300) : r.nextInt(60);
            unCas(r, taille);
        }
    }

    @Test
    void listeDeTenena() throws Exception {
        // ordre de grandeur de la liste d'Evaluation des ventes de Tenena et de la copie laborex_v1_db (5 932)
        Random r = new Random(GRAINE + 1);
        for (int i = 0; i < 5; i++) {
            unCas(r, 4000 + r.nextInt(2000));
        }
    }
}
