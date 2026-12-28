/* global Ext, PrestigeConfirmation, testextjs */

/*
 * TVA d'un bon de livraison comparee a celle de ses produits (demande du 26/12), sous le champ « Montant TVA » de
 * « Créer BL » et de la modification du bon. La TVA des produits vient du serveur, qui decide seul : hors tolerance il
 * refuse, et la fenetre propose de reprendre la TVA des produits ou de garder la saisie en disant pourquoi. Aucune
 * fenetre surgissante : la confirmation est dans le bouton « Enregistrer ». Parametre a 0 : rien ne s'affiche.
 */
Ext.define('testextjs.view.commandemanagement.cmde_passees.ControleTva', {
    extend: 'Ext.container.Container',
    requires: ['testextjs.view.commandemanagement.cmde_passees.MontantBl'],
    CODE: 'TVA_BL_A_VERIFIER',
    MOTIF_MIN: 5,
    hidden: true,
    layout: 'anchor',
    defaults: {anchor: '100%'},
    cls: 'bl-controle-tva',

    /* fournis par la fenetre : champTva(), champHt(), bouton(), adresse() (null : rien a lire), parametres(),
       texteBouton() (texte du bouton quand la TVA n'attend pas de reponse) */

    initComponent: function () {
        var me = this;
        me.items = [
            {xtype: 'component', itemId: 'tvaInfo', style: 'color:#5a6b7d;font-size:11px;margin:0 0 5px 120px;'},
            {xtype: 'textfield', itemId: 'tvaMotif', hidden: true, fieldLabel: 'Raison', emptyText: 'Pourquoi gardez-vous cette TVA ?',
                labelAlign: 'right', labelWidth: 115, msgTarget: 'side', maxLength: 150, enforceMaxLength: true,
                listeners: {
                    afterrender: function (c) {
                        c.inputEl.set({autocomplete: 'off'});
                    },
                    specialkey: function (f, e) {
                        if (e.getKey() === e.ENTER) {
                            e.stopEvent();
                            me.bouton().focus();
                        }
                    }
                }}
        ];
        me.lireBientot = Ext.Function.createBuffered(me.lire, 300, me);
        me.callParent(arguments);
        me.down('#tvaInfo').on('afterrender', function (c) {
            c.getEl().on('click', function (e) {
                e.stopEvent();
                me.utiliser();
            }, me, {delegate: '[data-tva-utiliser]'});
        });
    },

    francs: function (v) {
        return testextjs.view.commandemanagement.cmde_passees.MontantBl.francs(v);
    },

    /** TVA des produits, relue quand le montant HT, les frais ou le BLV changent. */
    lire: function () {
        var me = this, adresse;
        if (me.isDestroyed || !(adresse = me.adresse())) {
            return;
        }
        var demande = me.demande = (me.demande || 0) + 1, p = me.parametres() || {}, brut = me.champHt().getValue();
        p.ht = brut === '' || brut === null ? null : me.francs(brut);
        Ext.Object.each(Ext.apply({}, p), function (cle, v) {
            if (v === null || v === undefined || v === '') {
                delete p[cle];
            }
        });
        Ext.Ajax.request({
            url: adresse, method: 'GET', params: p,
            success: function (resp) {
                var r = Ext.JSON.decode(resp.responseText, true) || {};
                if (me.isDestroyed || demande !== me.demande || !r.success || !r.actif) {
                    return;
                }
                /* le HT ou le BLV a change la TVA des produits : l'ancienne question ne vaut plus */
                if (me.refus && r.tvaAttendue !== me.attendue) {
                    me.oublier();
                }
                me.attendue = r.tvaAttendue;
                me.taxable = r.taxable;
                me.fiches = r.fiches || [];
                me.absentes = r.lignesNonReprises || 0;
                me.tvaAbsente = r.tvaNonReprise || 0;
                me.afficher();
            }
        });
    },

    saisie: function () {
        var v = this.champTva().getValue();
        return v === null || v === undefined || Ext.String.trim(String(v)) === '' ? null : this.francs(v);
    },

    afficher: function () {
        var me = this, M = testextjs.view.commandemanagement.cmde_passees.MontantBl, tva = me.saisie(), a = me.attendue;
        if (a === undefined) {
            return;
        }
        /* meme ecart admis que le serveur (100 F + 10 %) : simple couleur, le serveur decide */
        var loin = tva !== null && 10 * Math.abs(tva - a) > 1000 + Math.abs(a);
        me.down('#tvaInfo').update((me.refus ? '<span class="tva-refus" style="color:#b45309;font-weight:bold">' + Ext.String.htmlEncode(me.refus) + '</span><br>' : '')
                + 'TVA des produits du bon : <b' + (loin ? ' style="color:#b45309"' : '') + '>' + M.formater(a) + ' F</b>'
                + (me.taxable === 0 ? ' (aucun produit taxable)' : '')
                + (tva !== a ? ' · <a href="#" data-tva-utiliser="1" style="color:#1E5FA8;font-weight:bold">Utiliser ce montant</a>' : '') + me.duFichier());
        me.montrer();
    },

    /** Demande du 28/12 : fiches que le BL va corriger, et TVA des lignes du fichier absentes de la commande. */
    duFichier: function () {
        var me = this, M = testextjs.view.commandemanagement.cmde_passees.MontantBl, n = (me.fiches || []).length, t = '';
        if (n) {
            var noms = Ext.Array.map(me.fiches, function (f) {
                return Ext.String.htmlEncode(f.nom) + ' : ' + (f.avant === null ? 'aucun taux' : f.avant + ' %') + ' → ' + f.apres + ' %';
            });
            t += '<br><span class="tva-fiches" style="cursor:help" data-qtip="' + Ext.String.htmlEncode(noms.slice(0, 25).join('<br>') + (n > 25 ? '<br>et ' + (n - 25) + ' autres' : ''))
                    + '"><b>' + n + ' fiche' + (n > 1 ? 's prendront' : ' prendra') + '</b> le taux du fichier : <u>' + (n > 1 ? 'voir lesquelles' : 'voir laquelle') + '</u></span>';
        }
        if (me.absentes) {
            t += '<br><span class="tva-absentes">' + me.absentes + ' ligne' + (me.absentes > 1 ? 's' : '') + ' du fichier hors commande : TVA <b>' + M.formater(me.tvaAbsente) + ' F</b> en plus</span>';
        }
        return t;
    },

    /** La fenetre s'agrandit de ce qui s'affiche, sans jamais depasser l'ecran. */
    montrer: function () {
        var me = this, voulu = 22 + ((me.fiches || []).length ? 15 : 0) + (me.absentes ? 15 : 0) + (me.refus ? 32 : 0) + (me.down('#tvaMotif').isHidden() ? 0 : 30), win = me.up('window');
        me.show();
        if (!win || voulu === (me.ajout || 0)) {
            return;
        }
        var ecran = Ext.Element.getViewportHeight() - 10, hauteur = win.getHeight() + voulu - (me.ajout || 0);
        me.ajout = voulu;
        if (hauteur > ecran) {
            hauteur = ecran;
            win.down('form').setAutoScroll(true);
        }
        win.setHeight(hauteur);
        if (win.getY() + hauteur > ecran) {
            win.setPosition(win.getX(), Math.max(0, ecran - hauteur));
        }
    },

    utiliser: function () {
        var champ = this.champTva();
        champ.setValue(String(this.attendue));
        champ.checkChange();
        champ.clearInvalid();
        this.bouton().focus();
    },

    /** A brancher sur le changement de la TVA : la question ne vaut que pour la TVA refusee. */
    tvaChangee: function () {
        if (this.refus && this.saisie() !== this.tvaRefusee) {
            this.oublier();
        }
        this.afficher();
    },

    oublier: function () {
        var me = this, motif = me.down('#tvaMotif'), b = me.bouton();
        me.refus = null;
        motif.hide();
        motif.setValue('');
        motif.clearInvalid();
        b.setText(me.texteBouton());
        if (me.texteBouton() === 'Enregistrer') {
            PrestigeConfirmation.desarmer(b);
        }
    },

    /** Refus du serveur : true s'il porte sur la TVA (la fenetre reste ouverte, saisie gardee). */
    refuser: function (r, message, tva) {
        var me = this, motif = me.down('#tvaMotif');
        if (!r || r.code !== me.CODE) {
            return false;
        }
        me.refus = message;
        me.tvaRefusee = tva;
        me.demande = (me.demande || 0) + 1;
        me.attendue = r.tvaAttendue;
        me.gardable = r.peutGarder === true;
        if (me.gardable) {
            motif.show();
            me.bouton().setText('Garder ma TVA ?');
            PrestigeConfirmation.armer(me.bouton());
        }
        me.afficher();
        (me.gardable ? motif : me.champTva()).focus(true, 50);
        return true;
    },

    /** Raison a envoyer : null si rien n'est demande, false si elle manque (message a cote du champ). */
    motif: function (tva) {
        var me = this, motif = me.down('#tvaMotif');
        if (!me.refus || !me.gardable || tva !== me.tvaRefusee) {
            return null;
        }
        var texte = Ext.String.trim(motif.getValue() || '').replace(/\s+/g, ' ');
        if (texte.length < me.MOTIF_MIN) {
            motif.markInvalid('Dites en quelques mots pourquoi cette TVA est gardée (' + me.MOTIF_MIN + ' caractères au moins)');
            motif.focus(true);
            return false;
        }
        return texte;
    }
});
